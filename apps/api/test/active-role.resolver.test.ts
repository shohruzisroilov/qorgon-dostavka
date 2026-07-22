import { describe, it, expect } from 'vitest';
import { RoleName, UserRoleStatus, type CachedIdentity, type RoleAssignment } from '@qorgon/types';
import { resolveActiveRole } from '../src/modules/auth/active-role.resolver';
import { AppError, ErrorCode } from '../src/shared/errors/app-error';

function role(partial: Partial<RoleAssignment> & { role: RoleName }): RoleAssignment {
  return {
    userRoleId: partial.userRoleId ?? `ur-${partial.role}`,
    role: partial.role,
    status: UserRoleStatus.ACTIVE,
    neighborhoodId: partial.neighborhoodId ?? null,
    storeId: partial.storeId ?? null,
    courierId: partial.courierId ?? null,
  };
}

function identity(assigned: RoleAssignment | null, suspended = false): CachedIdentity {
  return {
    userId: 'user-1',
    telegramId: '12345',
    isBlocked: false,
    tokenVersion: 0,
    role: assigned,
    suspended,
  };
}

describe('resolveActiveRole — bitta user, bitta rol', () => {
  it('biriktirilgan rolni qaytaradi', () => {
    const courier = role({ role: RoleName.COURIER, neighborhoodId: 'n-1', courierId: 'c-1' });

    expect(resolveActiveRole(identity(courier))).toEqual(courier);
  });

  it('rol yo\'q bo\'lsa NO_ACTIVE_ROLE beradi', () => {
    try {
      resolveActiveRole(identity(null));
      expect.unreachable();
    } catch (e) {
      expect((e as AppError).code).toBe(ErrorCode.NO_ACTIVE_ROLE);
      expect((e as AppError).statusCode).toBe(403);
    }
  });

  it('SUSPENDED rol — aniq bloklangan xabarini (USER_BLOCKED) beradi', () => {
    // `IdentityService` suspend qilingan biriktirmani `role: null` ga
    // aylantiradi, LEKIN `suspended: true` ni saqlaydi. Shu bilan
    // "bloklangan" holat "umuman rolsiz" dan ajraladi — foydalanuvchiga
    // "Mahalla administratoriga murojaat qiling" deb aniq aytiladi.
    try {
      resolveActiveRole(identity(null, true));
      expect.unreachable();
    } catch (e) {
      expect((e as AppError).code).toBe(ErrorCode.USER_BLOCKED);
      expect((e as AppError).statusCode).toBe(403);
    }
  });

  it('client rolni TAKLIF QILA OLMAYDI — funksiya faqat identity ni oladi', () => {
    // Regressiya himoyasi: ilgari `resolveActiveRole(identity, requestedRole)`
    // ikkinchi argument qabul qilardi va `X-Active-Role` header'i orqali
    // rol tanlanardi. Endi bunday kanal yo'q — imzoning o'zi buni
    // kafolatlaydi.
    expect(resolveActiveRole).toHaveLength(1);
  });
});
