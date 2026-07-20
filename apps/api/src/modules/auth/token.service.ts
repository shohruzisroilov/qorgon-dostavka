import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify, errors as joseErrors } from 'jose';
import type { PrismaClient } from '@prisma/client';
import { TokenType, type AccessTokenPayload } from '@qorgon/types';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

export interface TokenServiceConfig {
  secret: string;
  issuer: string;
  audience: string;
  accessTtlSeconds: number;
  refreshTtlDays: number;
}

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  sessionId: string;
}

export interface SessionMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export class TokenService {
  private readonly key: Uint8Array;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: TokenServiceConfig,
  ) {
    this.key = new TextEncoder().encode(config.secret);
  }

  // ───────────────────────────────────────────────────────────────────
  // Access token
  // ───────────────────────────────────────────────────────────────────

  async signAccessToken(params: {
    userId: string;
    sessionId: string;
    tokenVersion: number;
  }): Promise<string> {
    return new SignJWT({
      sid: params.sessionId,
      ver: params.tokenVersion,
      typ: TokenType.ACCESS,
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(params.userId)
      .setIssuedAt()
      .setIssuer(this.config.issuer)
      .setAudience(this.config.audience)
      .setExpirationTime(`${this.config.accessTtlSeconds}s`)
      .sign(this.key);
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    let payload: Record<string, unknown>;

    try {
      const result = await jwtVerify(token, this.key, {
        issuer: this.config.issuer,
        audience: this.config.audience,
        // Faqat HS256 qabul qilamiz. Bu `alg: none` va algoritm almashtirish
        // (algorithm confusion) hujumlarini bloklaydi.
        algorithms: ['HS256'],
      });
      payload = result.payload as Record<string, unknown>;
    } catch (error) {
      if (error instanceof joseErrors.JWTExpired) {
        throw AppError.unauthenticated(ErrorCode.TOKEN_EXPIRED, 'Access token muddati tugagan');
      }
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        `Access token yaroqsiz: ${(error as Error).message}`,
      );
    }

    // Token turini tekshirish — refresh tokenni access sifatida ishlatishning oldini oladi.
    if (payload.typ !== TokenType.ACCESS) {
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        `Kutilgan token turi "${TokenType.ACCESS}", kelgani "${String(payload.typ)}"`,
      );
    }

    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
      throw AppError.unauthenticated(ErrorCode.INVALID_CREDENTIALS, 'Token payload to\'liq emas');
    }

    if (typeof payload.ver !== 'number') {
      throw AppError.unauthenticated(ErrorCode.INVALID_CREDENTIALS, 'Token payload ichida ver yo\'q');
    }

    return payload as unknown as AccessTokenPayload;
  }

  // ───────────────────────────────────────────────────────────────────
  // Refresh token
  // ───────────────────────────────────────────────────────────────────

  /**
   * Refresh token — JWT emas, 32 baytlik tasodifiy qiymat.
   *
   * Nega JWT emas: JWT'ni bekor qilib bo'lmaydi (u o'zini o'zi tasdiqlaydi).
   * Opaque token esa DB qatoriga bog'langan — uni istalgan payt bekor qilamiz,
   * bu esa reuse detection va "barcha qurilmadan chiqish" uchun shart.
   */
  private static generateRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  /** Xom token hech qachon saqlanmaydi — faqat uning hash'i. */
  private static hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Yangi login sessiyasi ochadi (yangi familyId bilan).
   */
  async issueSession(
    params: { userId: string; tokenVersion: number },
    metadata: SessionMetadata = {},
  ): Promise<IssuedSession> {
    const familyId = randomUUID();
    const refreshToken = TokenService.generateRefreshToken();

    await this.prisma.refreshToken.create({
      data: {
        userId: params.userId,
        tokenHash: TokenService.hashToken(refreshToken),
        familyId,
        userAgent: metadata.userAgent?.slice(0, 512),
        ipAddress: metadata.ipAddress,
        expiresAt: this.refreshExpiryDate(),
      },
    });

    const accessToken = await this.signAccessToken({
      userId: params.userId,
      sessionId: familyId,
      tokenVersion: params.tokenVersion,
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.config.accessTtlSeconds,
      sessionId: familyId,
    };
  }

  /**
   * Refresh token rotatsiyasi + reuse detection.
   *
   * Bekor qilingan token qayta ishlatilsa — bu o'g'irlik signali. Shu holatda
   * butun oila (familyId) yopiladi: haqiqiy foydalanuvchi ham, hujumchi ham
   * chiqarib yuboriladi va foydalanuvchi qayta login qilishga majbur bo'ladi.
   */
  async rotateRefreshToken(
    rawToken: string,
    metadata: SessionMetadata = {},
  ): Promise<{ session: IssuedSession; userId: string }> {
    const tokenHash = TokenService.hashToken(rawToken);

    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, tokenVersion: true, isBlocked: true } } },
    });

    if (!existing) {
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        'Refresh token DB\'da topilmadi',
      );
    }

    // ⚠ REUSE DETECTED
    if (existing.revokedAt !== null) {
      await this.revokeFamily(existing.familyId, 'REFRESH_TOKEN_REUSE_DETECTED');
      throw AppError.unauthenticated(
        ErrorCode.SESSION_REVOKED,
        `Bekor qilingan refresh token qayta ishlatildi (family=${existing.familyId})`,
      );
    }

    if (existing.expiresAt <= new Date()) {
      throw AppError.unauthenticated(ErrorCode.TOKEN_EXPIRED, 'Refresh token muddati tugagan');
    }

    if (existing.user.isBlocked) {
      throw AppError.forbidden(ErrorCode.USER_BLOCKED, 'Foydalanuvchi bloklangan');
    }

    const newRawToken = TokenService.generateRefreshToken();

    // Eskisini bekor qilish va yangisini yaratish — ATOMIK.
    // Aks holda parallel ikki refresh so'rovi ikkita yaroqli token yaratib,
    // reuse detection'ni chalg'itishi mumkin.
    await this.prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: TokenService.hashToken(newRawToken),
          familyId: existing.familyId,
          userAgent: metadata.userAgent?.slice(0, 512),
          ipAddress: metadata.ipAddress,
          expiresAt: this.refreshExpiryDate(),
        },
      });

      // `updateMany` + `revokedAt: null` sharti — optimistik qulf vazifasini
      // bajaradi: agar boshqa parallel so'rov ulgurgan bo'lsa, count 0 qaytadi.
      const updated = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedById: created.id },
      });

      if (updated.count === 0) {
        throw AppError.unauthenticated(
          ErrorCode.SESSION_REVOKED,
          'Refresh token parallel so\'rovda allaqachon rotatsiyalangan',
        );
      }
    });

    const accessToken = await this.signAccessToken({
      userId: existing.userId,
      sessionId: existing.familyId,
      tokenVersion: existing.user.tokenVersion,
    });

    return {
      userId: existing.userId,
      session: {
        accessToken,
        refreshToken: newRawToken,
        expiresIn: this.config.accessTtlSeconds,
        sessionId: existing.familyId,
      },
    };
  }

  /** Bitta refresh tokenni bekor qiladi (oddiy logout). */
  async revokeToken(rawToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: TokenService.hashToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Bitta sessiya oilasini to'liq bekor qiladi. */
  async revokeFamily(familyId: string, _reason: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Foydalanuvchining BARCHA sessiyalarini yopadi.
   * `tokenVersion`ni oshirish — hali muddati tugamagan access tokenlarni ham
   * bir zumda kuchsizlantiradi (refresh tokenlarni bekor qilishning o'zi
   * ularni to'xtatmaydi, chunki access token stateless).
   */
  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: { tokenVersion: { increment: 1 } },
      }),
    ]);
  }

  private refreshExpiryDate(): Date {
    return new Date(Date.now() + this.config.refreshTtlDays * 24 * 60 * 60 * 1000);
  }
}
