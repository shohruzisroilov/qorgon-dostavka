import { describe, it, expect, vi } from 'vitest';
import { RoleName } from '@qorgon/types';
import { RoleClaimService } from '../src/modules/roles/role-claim.service';
import { AppError, ErrorCode } from '../src/shared/errors/app-error';

/**
 * Telefon raqami bo'yicha rol biriktirish.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Bu servis foydalanuvchining ROLINI o'zgartiradi — ya'ni butun
 *  avtorizatsiya natijasini. Xato ishlashi ikki tomonlama xavfli:
 *  kerakmaganda ishga tushsa huquq beradi, kerak bo'lganda
 *  ishlamasa esa kuryer tizimga umuman kira olmaydi.
 *
 *  Ayniqsa muhimi — "faqat CUSTOMER almashadi" qoidasi. Usiz admin
 *  o'z telefonini kiritganda jimgina huquqini yo'qotib qo'yardi.
 * ══════════════════════════════════════════════════════════════════════
 */

const USER_ID = 'user-1';
const PHONE = '+998901234567';

function mockPrisma(overrides: {
  currentRole?: RoleName | null;
  courier?: { id: string; neighborhoodId: string } | null;
  store?: { id: string; neighborhoodId: string } | null;
}) {
  const { currentRole = RoleName.CUSTOMER, courier = null, store = null } = overrides;

  const userRoleUpdate = vi.fn().mockResolvedValue({});

  const tx = {
    userRole: { update: userRoleUpdate },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };

  return {
    userRole: {
      findUnique: vi.fn().mockResolvedValue(
        currentRole ? { id: 'ur-1', role: { name: currentRole } } : null,
      ),
    },
    courier: { findFirst: vi.fn().mockResolvedValue(courier) },
    store: { findFirst: vi.fn().mockResolvedValue(store) },
    role: { findUnique: vi.fn().mockResolvedValue({ id: 'role-target' }) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    __userRoleUpdate: userRoleUpdate,
  } as any;
}

function mockIdentity() {
  return { invalidate: vi.fn().mockResolvedValue(undefined) } as any;
}

describe('RoleClaimService.claimByPhone', () => {
  it('mos kuryer topilsa CUSTOMER rolini COURIER ga almashtiradi', async () => {
    const prisma = mockPrisma({ courier: { id: 'c-1', neighborhoodId: 'n-1' } });
    const identity = mockIdentity();

    const claimed = await new RoleClaimService(prisma, identity).claimByPhone(USER_ID, PHONE);

    expect(claimed).toBe(true);
    expect(prisma.__userRoleUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ur-1' },
        data: expect.objectContaining({ courierId: 'c-1', neighborhoodId: 'n-1', storeId: null }),
      }),
    );

    // Cache tozalanmasa foydalanuvchi TTL tugaguncha eski interfeysni ko'rardi.
    expect(identity.invalidate).toHaveBeenCalledWith(USER_ID);
  });

  it('mos yozuv topilmasa jimgina false qaytaradi', async () => {
    const prisma = mockPrisma({});

    const claimed = await new RoleClaimService(prisma, mockIdentity()).claimByPhone(USER_ID, PHONE);

    expect(claimed).toBe(false);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('ADMIN rolini HECH QACHON pasaytirmaydi', async () => {
    // Admin o'z telefonini kiritdi va o'sha raqam kuryer yozuvida ham bor.
    // Rolni avtomatik pasaytirish uni tizimdan chiqarib yuborardi.
    const prisma = mockPrisma({
      currentRole: RoleName.ADMIN,
      courier: { id: 'c-1', neighborhoodId: 'n-1' },
    });

    const claimed = await new RoleClaimService(prisma, mockIdentity()).claimByPhone(USER_ID, PHONE);

    expect(claimed).toBe(false);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('allaqachon COURIER bo\'lgan userga qayta tegmaydi', async () => {
    const prisma = mockPrisma({
      currentRole: RoleName.COURIER,
      courier: { id: 'c-2', neighborhoodId: 'n-2' },
    });

    const claimed = await new RoleClaimService(prisma, mockIdentity()).claimByPhone(USER_ID, PHONE);

    expect(claimed).toBe(false);
  });

  it('raqam ham kuryerga, ham do\'konga tegishli bo\'lsa xato beradi', async () => {
    // Ma'lumot xatosi. Tanlab olish o'rniga to'xtaymiz — noto'g'ri rolni
    // avtomatik berish eng yomon natija bo'lardi.
    const prisma = mockPrisma({
      courier: { id: 'c-1', neighborhoodId: 'n-1' },
      store: { id: 's-1', neighborhoodId: 'n-1' },
    });

    const service = new RoleClaimService(prisma, mockIdentity());

    await expect(service.claimByPhone(USER_ID, PHONE)).rejects.toThrowError(AppError);
    await expect(service.claimByPhone(USER_ID, PHONE)).rejects.toMatchObject({
      code: ErrorCode.CONFLICT,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('faqat biriktirilmagan yozuvni qidiradi (band kuryerni tortib olib bo\'lmaydi)', async () => {
    const prisma = mockPrisma({ courier: { id: 'c-1', neighborhoodId: 'n-1' } });

    await new RoleClaimService(prisma, mockIdentity()).claimByPhone(USER_ID, PHONE);

    expect(prisma.courier.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { phoneNumber: PHONE, userRole: null } }),
    );
  });
});
