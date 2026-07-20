import type { Prisma, PrismaClient } from '@prisma/client';
import type { AuthContext } from '@qorgon/types';

/**
 * Audit action'lari (biznes qoida #24).
 *
 * String konstanta sifatida, enum emas: yangi action turi qo'shilganda
 * DB migration talab qilinmasin. Lekin konstanta orqali — imlo xatosi
 * compile-time'da ushlansin.
 */
export const AuditAction = {
  // Auth / rollar
  ROLE_SWITCHED: 'ROLE_SWITCHED',
  ROLE_ASSIGNED: 'ROLE_ASSIGNED',
  ROLE_SUSPENDED: 'ROLE_SUSPENDED',
  ROLE_ACTIVATED: 'ROLE_ACTIVATED',
  USER_BLOCKED: 'USER_BLOCKED',
  USER_UNBLOCKED: 'USER_UNBLOCKED',
  SESSIONS_REVOKED: 'SESSIONS_REVOKED',

  // Invite codes
  INVITE_CODE_CREATED: 'INVITE_CODE_CREATED',
  INVITE_CODE_REVOKED: 'INVITE_CODE_REVOKED',
  INVITE_CODE_REDEEMED: 'INVITE_CODE_REDEEMED',

  // Do'kon / kuryer
  STORE_CREATED: 'STORE_CREATED',
  STORE_STATUS_CHANGED: 'STORE_STATUS_CHANGED',
  COURIER_CREATED: 'COURIER_CREATED',
  COURIER_STATUS_CHANGED: 'COURIER_STATUS_CHANGED',

  // Moliya
  BALANCE_TOPUP: 'BALANCE_TOPUP',
  BALANCE_ADJUSTED: 'BALANCE_ADJUSTED',

  // Tizim
  SETTING_UPDATED: 'SETTING_UPDATED',
  ORDER_CANCELLED_BY_ADMIN: 'ORDER_CANCELLED_BY_ADMIN',
} as const;

export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

export interface AuditEntry {
  actorUserId: string;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  /** SUPER_ADMIN qamrovi uchun — global amallarda `null`. */
  neighborhoodId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

/**
 * Audit log yozuvchi.
 *
 * MUHIM: `write` metodi TRANZAKSIYA ICHIDA chaqirilishi kerak (`tx`
 * parametri bilan). Sabab — audit yozuvi va u tasvirlaydigan amal
 * bo'linmas bo'lishi shart. Agar amal bajarilib, audit yozuv xato bersa
 * (yoki aksincha), audit trail haqiqatga mos kelmay qoladi va u moliyaviy
 * nizoda dalil sifatida ishlatib bo'lmaydi.
 */
export class AuditService {
  constructor(private readonly prisma: PrismaClient) {}

  async write(
    entry: AuditEntry,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;

    await client.auditLog.create({
      data: {
        actorUserId: entry.actorUserId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        neighborhoodId: entry.neighborhoodId ?? null,
        metadata: entry.metadata ?? undefined,
        ipAddress: entry.ipAddress ?? null,
      },
    });
  }

  /**
   * Auth kontekstidan audit yozuvining umumiy qismlarini to'ldiradi.
   *
   * `neighborhoodId` faol roldan olinadi — ya'ni SUPER_ADMIN qilgan amal
   * avtomatik uning mahallasiga bog'lanadi va keyinchalik u faqat o'z
   * mahallasidagi loglarni ko'ra oladi.
   */
  fromAuth(
    auth: AuthContext,
    entry: Omit<AuditEntry, 'actorUserId' | 'neighborhoodId'> & {
      neighborhoodId?: string | null;
    },
  ): AuditEntry {
    return {
      ...entry,
      actorUserId: auth.userId,
      neighborhoodId:
        entry.neighborhoodId !== undefined
          ? entry.neighborhoodId
          : auth.activeRole.neighborhoodId,
    };
  }
}
