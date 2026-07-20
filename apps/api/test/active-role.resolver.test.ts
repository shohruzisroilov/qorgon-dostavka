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

function identity(roles: RoleAssignment[], defaultUserRoleId: string | null = null): CachedIdentity {
  return {
    userId: 'user-1',
    telegramId: '12345',
    isBlocked: false,
    tokenVersion: 0,
    defaultUserRoleId,
    roles,
  };
}

describe('resolveActiveRole — huquq oshirish (privilege escalation) himoyasi', () => {
  it('biriktirilmagan rol so\'ralganda 403 beradi (jimgina fallback QILMAYDI)', () => {
    const id = identity([role({ role: RoleName.CUSTOMER })]);

    // Klassik hujum: client o'zini ADMIN deb e'lon qiladi.
    expect(() => resolveActiveRole(id, RoleName.ADMIN)).toThrowError(AppError);

    try {
      resolveActiveRole(id, RoleName.ADMIN);
    } catch (e) {
      expect((e as AppError).code).toBe(ErrorCode.ROLE_NOT_ASSIGNED);
      expect((e as AppError).statusCode).toBe(403);
    }
  });

  it('SUSPENDED rol identity.roles ga tushmagani uchun tanlanmaydi', () => {
    // IdentityService faqat ACTIVE rollarni yuklaydi, shuning uchun
    // suspend qilingan COURIER bu yerda umuman ko'rinmaydi.
    const id = identity([role({ role: RoleName.CUSTOMER })]);
    expect(() => resolveActiveRole(id, RoleName.COURIER)).toThrowError(AppError);
  });

  it('mavjud rol so\'ralganda o\'shani qaytaradi', () => {
    const courier = role({ role: RoleName.COURIER, neighborhoodId: 'n-1', courierId: 'c-1' });
    const id = identity([role({ role: RoleName.CUSTOMER }), courier]);

    expect(resolveActiveRole(id, RoleName.COURIER)).toEqual(courier);
  });

  it('hech qanday faol rol bo\'lmasa NO_ACTIVE_ROLE beradi', () => {
    try {
      resolveActiveRole(identity([]));
      expect.unreachable();
    } catch (e) {
      expect((e as AppError).code).toBe(ErrorCode.NO_ACTIVE_ROLE);
    }
  });
});

describe('resolveActiveRole — default tanlash', () => {
  it('header berilmasa defaultUserRoleId ishlatiladi', () => {
    const courier = role({ role: RoleName.COURIER, userRoleId: 'ur-courier' });
    const id = identity([role({ role: RoleName.CUSTOMER }), courier], 'ur-courier');

    expect(resolveActiveRole(id).role).toBe(RoleName.COURIER);
  });

  it('defaultUserRoleId suspend qilingan bo\'lsa CUSTOMER ga tushadi', () => {
    // `roles`da yo'q (suspend qilingan), lekin User.activeUserRoleId hali eski.
    const id = identity([role({ role: RoleName.CUSTOMER })], 'ur-suspended-courier');

    expect(resolveActiveRole(id).role).toBe(RoleName.CUSTOMER);
  });

  it('bir xil rol bir nechta mahallada bo\'lsa aniq tanlovni talab qiladi', () => {
    const id = identity([
      role({ role: RoleName.COURIER, userRoleId: 'ur-a', neighborhoodId: 'n-a' }),
      role({ role: RoleName.COURIER, userRoleId: 'ur-b', neighborhoodId: 'n-b' }),
    ]);

    // Faqat rol nomi yetarli emas — noto'g'ri mahalla tanlansa scope
    // izolyatsiyasi buzilardi.
    expect(() => resolveActiveRole(id, RoleName.COURIER)).toThrowError(AppError);
  });
});
