import { Prisma, type PrismaClient } from '@prisma/client';
import {
  RoleName,
  UserRoleStatus,
  type AuthSessionDto,
  type RoleAssignment,
  type RoleAssignmentDto,
} from '@qorgon/types';
import { getPermissionsForRole } from '@qorgon/shared';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { TelegramVerifyService, type TelegramUser } from './telegram-verify.service';
import { TokenService, type SessionMetadata } from './token.service';
import { IdentityService } from './identity.service';
import { PasswordService } from '@qorgon/crypto';
import { resolveActiveRole } from './active-role.resolver';

/**
 * Admin saytiga kira oladigan rollar.
 *
 * Mini App rollari (mijoz, do'konchi, kuryer) parol bilan kira olmaydi
 * — ular uchun Telegram yagona usul. Aks holda kimdir do'konchiga parol
 * qo'yib, uni admin saytiga kiritishga urinishi mumkin edi.
 */
const WEB_LOGIN_ROLES: readonly RoleName[] = [RoleName.ADMIN, RoleName.SUPER_ADMIN];

/**
 * Mavjud bo'lmagan login uchun tekshiriladigan soxta xesh.
 *
 * Tasodifiy qiymatdan olingan haqiqiy argon2id xeshi — hech qanday
 * parol unga mos kelmaydi, lekin `verify` to'liq hisobni bajaradi.
 * Shu tufayli "login yo'q" va "parol xato" holatlari BIR XIL vaqtda
 * javob beradi.
 */
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$0lsz9f6Zvs7Q3BXbq7fJxg$PbA9wYaX+OI6W2cJg52dh6tSaHXE0YsZW2iR9UQFthY';

export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly telegramVerify: TelegramVerifyService,
    private readonly tokenService: TokenService,
    private readonly identityService: IdentityService,
    private readonly passwordService: PasswordService,
  ) {}

  /**
   * Telegram Mini App login.
   *
   * Oqim: initData tekshiruvi → findOrCreate → sessiya chiqarish.
   */
  async loginWithTelegram(
    initData: string,
    metadata: SessionMetadata = {},
  ): Promise<AuthSessionDto> {
    // Kriptografik tekshiruv. Bundan keyingina `user` ma'lumotiga ishonamiz.
    const verified = this.telegramVerify.verify(initData);

    return this.loginWithTelegramUser(verified.user, metadata);
  }

  /**
   * Tasdiqlangan Telegram foydalanuvchisi uchun sessiya ochadi.
   *
   * ══════════════════════════════════════════════════════════════════
   *  DIQQAT: bu metod `tgUser` ni TEKSHIRMAYDI — u allaqachon
   *  tasdiqlangan deb hisoblaydi. Chaqiruvchi ishonchni O'ZI
   *  isbotlashi shart. Hozircha ikki manba bor va ikkalasi ham
   *  kriptografik:
   *
   *    • Mini App  → `initData` HMAC imzosi (`telegramVerify.verify`)
   *    • Native    → bot webhook'i, `secret_token` bilan himoyalangan
   *                  (`device-auth.service.ts`)
   *
   *  Uchinchi chaqiruvchi qo'shilsa, u ham shu darajadagi isbotni
   *  keltirishi kerak. Client'dan kelgan `telegramId` ga ishonib bu
   *  metodni chaqirish — butun autentifikatsiyani ochib yuboradi.
   * ══════════════════════════════════════════════════════════════════
   */
  async loginWithTelegramUser(
    tgUser: TelegramUser,
    metadata: SessionMetadata = {},
  ): Promise<AuthSessionDto> {
    // 1. User'ni topamiz yoki yaratamiz (CUSTOMER roli bilan).
    const userId = await this.findOrCreateUser(tgUser);

    // 2. Kontekstni yuklaymiz (yangi yaratilgan bo'lsa cache bo'sh — DB'dan keladi).
    const identity = await this.identityService.loadIdentity(userId);

    if (identity.isBlocked) {
      throw AppError.forbidden(
        ErrorCode.USER_BLOCKED,
        'Hisobingiz bloklangan',
        `bloklangan user=${userId} login qilishga urindi`,
      );
    }

    const activeRole = resolveActiveRole(identity);

    // 4. Sessiya. `tokenVersion` identity'dan olinadi — token va DB izchil bo'lsin.
    const session = await this.tokenService.issueSession(
      { userId, tokenVersion: identity.tokenVersion },
      metadata,
    );

    await this.prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });

    return this.buildSessionDto(userId, session, activeRole);
  }

  /**
   * Admin sayti logini — login va parol.
   *
   * ══════════════════════════════════════════════════════════════════
   *  Xatolar ATAYLAB bir xil
   *
   *  "Bunday login yo'q" va "parol noto'g'ri" bir xil xabar qaytaradi.
   *  Farqli bo'lsa, hujumchi javobga qarab qaysi loginlar mavjudligini
   *  ro'yxatlab chiqardi (user enumeration) va keyin faqat o'shalarga
   *  parol tanlashga urinardi.
   *
   *  Login topilmaganda ham parol tekshiruvi BAJARILADI (soxta xesh
   *  ustida). Aks holda javob vaqti farq qilardi: mavjud bo'lmagan
   *  login darhol, mavjudi esa scrypt hisobidan keyin qaytardi — bu
   *  ham enumeration kanali.
   * ══════════════════════════════════════════════════════════════════
   */
  async loginWithPassword(
    credentials: { username: string; password: string },
    metadata: SessionMetadata = {},
  ): Promise<AuthSessionDto> {
    const username = credentials.username.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true, passwordHash: true, isBlocked: true },
    });

    // DIQQAT: `unauthenticated` imzosi `forbidden` dan FARQ qiladi —
    // ikkinchi argument `internalDetail`, uchinchisi mijozga
    // ko'rinadigan `message`. Almashtirilsa, ichki tafsilot (bu yerda
    // login) javobga chiqib ketadi.
    const invalid = () =>
      AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        `muvaffaqiyatsiz kirish urinishi: username=${username}`,
        'Login yoki parol noto\'g\'ri',
      );

    // Vaqt bo'yicha sizib chiqishni yopish uchun soxta xesh: bu hech
    // qachon mos kelmaydi, lekin argon2 hisobini to'liq bajaradi, ya'ni
    // mavjud bo'lmagan login ham xuddi mavjudi kabi kechikish bilan
    // javob beradi.
    //
    // Bu haqiqiy argon2id xesh (tasodifiy qiymatdan) — sintaktik
    // buzuq satr bo'lsa, `verify` darhol `false` qaytarib, hisobni
    // umuman bajarmasdi va kechikish farqi saqlanib qolardi.
    const hashToCheck = user?.passwordHash ?? DUMMY_HASH;

    const passwordOk = await this.passwordService.verify(credentials.password, hashToCheck);

    if (!user || !user.passwordHash || !passwordOk) throw invalid();

    if (user.isBlocked) {
      throw AppError.forbidden(
        ErrorCode.USER_BLOCKED,
        'Hisobingiz bloklangan',
        `bloklangan user=${user.id} saytga kirishga urindi`,
      );
    }

    const identity = await this.identityService.loadIdentity(user.id);

    // Rol tekshiruvi kirish nuqtasida: parol to'g'ri bo'lsa ham, admin
    // bo'lmagan hisob sayt uchun sessiya OLMAYDI.
    //
    // `identity.role` allaqachon faqat ACTIVE biriktirmani o'z ichiga
    // oladi (SUSPENDED bo'lsa `null`), shuning uchun status alohida
    // tekshirilmaydi.
    if (!identity.role || !WEB_LOGIN_ROLES.includes(identity.role.role as RoleName)) {
      throw AppError.forbidden(
        ErrorCode.FORBIDDEN,
        'Bu hisobda admin huquqi yo\'q',
        `user=${user.id} roli "${identity.role?.role ?? 'yo\'q'}" — ADMIN/SUPER_ADMIN emas`,
      );
    }

    const activeRole = resolveActiveRole(identity);

    const session = await this.tokenService.issueSession(
      { userId: user.id, tokenVersion: identity.tokenVersion },
      metadata,
    );

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.buildSessionDto(user.id, session, activeRole);
  }

  /**
   * O'z parolini o'zgartirish.
   *
   * Muvaffaqiyatli bo'lgach `tokenVersion` oshiriladi — bu BARCHA
   * mavjud access tokenlarni bir zumda kuchsizlantiradi, jumladan
   * hujumchi qo'lidagisini ham. Refresh tokenlar ham bekor qilinadi.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, username: true },
    });

    if (!user?.passwordHash || !user.username) {
      throw AppError.validation(
        'Bu hisob parol bilan ishlamaydi (Telegram orqali kiriladi)',
      );
    }

    const ok = await this.passwordService.verify(currentPassword, user.passwordHash);

    if (!ok) {
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        `user=${userId} parol o'zgartirishda joriy parolni noto'g'ri kiritdi`,
        'Joriy parol noto\'g\'ri',
      );
    }

    const passwordHash = await this.passwordService.hash(newPassword);

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });

    await this.tokenService.revokeAllSessions(userId);
    await this.identityService.invalidate(userId);
  }

  /**
   * Telegram ID bo'yicha user topish yoki yaratish (biznes qoida #4).
   *
   * PARALLELLIK: bir foydalanuvchi Mini App'ni ikki marta tez ochsa,
   * ikkita parallel so'rov ikkalasi ham "user yo'q" deb topib, ikkitasini
   * yaratishga urinadi. `telegramId @unique` buni DB darajasida bloklaydi
   * (P2002), biz esa bu holatni XATO emas, KUTILGAN holat sifatida
   * qayta ishlaymiz va mavjud userni qaytaramiz.
   */
  private async findOrCreateUser(tgUser: TelegramUser): Promise<string> {
    const telegramId = BigInt(tgUser.id);

    const existing = await this.prisma.user.findUnique({
      where: { telegramId },
      select: { id: true },
    });

    if (existing) {
      // Telegram profilidagi o'zgarishlarni sinxronlab qo'yamiz.
      await this.prisma.user.update({
        where: { id: existing.id },
        data: {
          firstName: tgUser.first_name,
          lastName: tgUser.last_name ?? null,
          telegramUsername: tgUser.username ?? null,
          languageCode: tgUser.language_code ?? null,
        },
      });
      return existing.id;
    }

    try {
      // User + CUSTOMER roli — BITTA tranzaksiyada. Aks holda user yaratilib,
      // rol yaratish xato bersa, "rolsiz user" qolib ketadi va u hech qachon
      // tizimga kira olmaydi (NO_ACTIVE_ROLE).
      return await this.prisma.$transaction(async (tx) => {
        const customerRole = await tx.role.findUnique({
          where: { name: RoleName.CUSTOMER },
          select: { id: true },
        });

        if (!customerRole) {
          // Seed bajarilmagan — bu konfiguratsiya xatosi, auth xatosi emas.
          throw new AppError({
            statusCode: 500,
            code: ErrorCode.INTERNAL_ERROR,
            message: 'Tizim sozlanmagan',
            internalDetail: 'CUSTOMER roli Role jadvalida yo\'q — seed bajarilmagan',
          });
        }

        const user = await tx.user.create({
          data: {
            telegramId,
            firstName: tgUser.first_name,
            lastName: tgUser.last_name ?? null,
            telegramUsername: tgUser.username ?? null,
            languageCode: tgUser.language_code ?? null,
          },
          select: { id: true },
        });

        await tx.userRole.create({
          data: {
            userId: user.id,
            roleId: customerRole.id,
            status: UserRoleStatus.ACTIVE,
            // CUSTOMER mahallaga qat'iy bog'lanmaydi — u onboarding'da
            // tanlanadi (`user.service.ts` → `updateMyProfile`).
            neighborhoodId: null,
          },
          select: { id: true },
        });

        return user.id;
      });
    } catch (error) {
      // P2002 = unique constraint buzildi → parallel so'rov ulgurgan.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await this.prisma.user.findUnique({
          where: { telegramId },
          select: { id: true },
        });
        if (raced) return raced.id;
      }
      throw error;
    }
  }

  /**
   * Refresh token almashtirish.
   *
   * Diqqat: yangi access token chiqarilgandan keyin ham identity QAYTA
   * yuklanadi. Sabab — foydalanuvchi refresh qilgan paytda uning roli
   * o'zgargan bo'lishi mumkin, va javobdagi `roles[]`/`activeRole` eng
   * so'nggi holatni ko'rsatishi kerak.
   */
  async refresh(rawRefreshToken: string, metadata: SessionMetadata = {}): Promise<AuthSessionDto> {
    const { session, userId } = await this.tokenService.rotateRefreshToken(
      rawRefreshToken,
      metadata,
    );

    const identity = await this.identityService.loadIdentity(userId);

    if (identity.isBlocked) {
      await this.tokenService.revokeAllSessions(userId);
      throw AppError.forbidden(ErrorCode.USER_BLOCKED, 'Hisobingiz bloklangan');
    }

    const activeRole = resolveActiveRole(identity);
    return this.buildSessionDto(userId, session, activeRole);
  }

  async logout(params: {
    userId: string;
    refreshToken?: string;
    allDevices: boolean;
  }): Promise<void> {
    if (params.allDevices) {
      await this.tokenService.revokeAllSessions(params.userId);
      await this.identityService.invalidate(params.userId);
      return;
    }

    if (params.refreshToken) {
      await this.tokenService.revokeToken(params.refreshToken);
    }
    // refreshToken berilmasa — access token o'z muddati bilan tugaydi.
    // Bu jimgina muvaffaqiyat, chunki logout hech qachon xato bermasligi kerak.
  }

  private async buildSessionDto(
    userId: string,
    session: { accessToken: string; refreshToken: string; expiresIn: number },
    role: RoleAssignment,
  ): Promise<AuthSessionDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        telegramId: true,
        firstName: true,
        lastName: true,
        telegramUsername: true,
        phoneNumber: true,
      },
    });

    // Yagona rol — demak ko'pi bilan bitta mahalla nomi kerak.
    const neighborhood = role.neighborhoodId
      ? await this.prisma.neighborhood.findUnique({
          where: { id: role.neighborhoodId },
          select: { name: true },
        })
      : null;

    const roleDto: RoleAssignmentDto = {
      userRoleId: role.userRoleId,
      role: role.role,
      neighborhoodId: role.neighborhoodId,
      neighborhoodName: neighborhood?.name ?? null,
      storeId: role.storeId,
      courierId: role.courierId,
    };

    return {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresIn: session.expiresIn,
      user: {
        id: user.id,
        // Saytdan kiradigan adminda Telegram hisobi bo'lmasligi mumkin.
        telegramId: user.telegramId?.toString() ?? null,
        firstName: user.firstName,
        lastName: user.lastName,
        telegramUsername: user.telegramUsername,
        phoneNumber: user.phoneNumber,
      },
      role: roleDto,
      permissions: [...getPermissionsForRole(role.role)],
    };
  }
}
