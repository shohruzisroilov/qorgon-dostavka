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

function identity(assigned: RoleAssignment | null): CachedIdentity {
  return {
    userId: 'user-1',
    telegramId: '12345',
    isBlocked: false,
    tokenVersion: 0,
    role: assigned,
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

  it('SUSPENDED rol identity ga umuman tushmaydi', () => {
    // `IdentityService` suspend qilingan biriktirmani `null` ga
    // aylantiradi — ya'ni bu yerda u "rol yo'q" dan farq qilmaydi va
    // foydalanuvchi hech qanday himoyalangan amalni bajara olmaydi.
    expect(() => resolveActiveRole(identity(null))).toThrowError(AppError);
  });

  it('client rolni TAKLIF QILA OLMAYDI — funksiya faqat identity ni oladi', () => {
    // Regressiya himoyasi: ilgari `resolveActiveRole(identity, requestedRole)`
    // ikkinchi argument qabul qilardi va `X-Active-Role` header'i orqali
    // rol tanlanardi. Endi bunday kanal yo'q — imzoning o'zi buni
    // kafolatlaydi.
    expect(resolveActiveRole).toHaveLength(1);
  });
});
