import { describe, it, expect, vi } from 'vitest';
import { RoleName, UserRoleStatus } from '@qorgon/types';
import { CourierService } from '../src/modules/couriers/courier.service';
import { ErrorCode } from '../src/shared/errors/app-error';

/**
 * Kuryer smenasi va balans to'sig'i.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Talab: "do'kon ham, kuryer ham balansida puli bo'lmasa ishni
 *  boshlay olmaydi". Do'kon tarafida to'siq bor edi, kuryerda esa
 *  UNUTILGAN — nol balansli kuryer onlayn bo'lib, buyurtma olib,
 *  komissiyani to'lay olmasdi.
 *
 *  Bu jimgina buziladigan qoida: UI da hech narsa o'zgarmaydi,
 *  faqat balans manfiyga ketadi. Shuning uchun test bilan
 *  mahkamlangan.
 * ══════════════════════════════════════════════════════════════════════
 */

const COURIER_ID = 'courier-1';

function mockAuth(): any {
  const role = {
    userRoleId: 'role-1',
    role: RoleName.COURIER,
    status: UserRoleStatus.ACTIVE,
    neighborhoodId: 'neighborhood-1',
    storeId: null,
    courierId: COURIER_ID,
  };

  return {
    userId: 'test-user-id',
    telegramId: 123456789n,
    roles: [role],
    activeRole: role,
    permissions: new Set(['courier:update_own_status']),
  };
}

/** Faqat `setOnline` uchun kerak bo'lgan minimal Prisma qirralari. */
function mockPrisma(courierStatus = 'ACTIVE') {
  return {
    courier: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ status: courierStatus }),
      update: vi.fn().mockResolvedValue({ isOnline: true }),
    },
    order: {
      count: vi.fn().mockResolvedValue(0),
    },
  } as any;
}

const sufficient = async () => ({ sufficient: true, amount: '50000', threshold: '10000' });
const insufficient = async () => ({ sufficient: false, amount: '0', threshold: '10000' });

describe('CourierService.setOnline — balans to\'sig\'i', () => {
  it('balans yetarli bo\'lmasa onlayn bo\'lishga ruxsat bermaydi', async () => {
    const service = new CourierService(mockPrisma());

    await expect(service.setOnline(mockAuth(), true, insufficient)).rejects.toMatchObject({
      code: ErrorCode.INSUFFICIENT_BALANCE,
    });
  });

  it('balans yetarli bo\'lsa onlayn qiladi', async () => {
    const service = new CourierService(mockPrisma());

    const result = await service.setOnline(mockAuth(), true, sufficient);

    expect(result.isOnline).toBe(true);
  });

  it('OFFLINE bo\'lishda balans tekshirilmaydi', async () => {
    // Balansi tugagan kuryerni smenada majburan ushlab turish
    // mantiqsiz — chiqish har doim ochiq bo'lishi kerak.
    const service = new CourierService(mockPrisma());
    const checkBalance = vi.fn(insufficient);

    await expect(service.setOnline(mockAuth(), false, checkBalance)).resolves.toBeDefined();
    expect(checkBalance).not.toHaveBeenCalled();
  });

  it('bloklangan kuryer balansi yetarli bo\'lsa ham onlayn bo\'la olmaydi', async () => {
    // Ruxsat tekshiruvi balansdan OLDIN bo'lishi kerak: aks holda
    // bloklangan kuryerga "balansingizni to'ldiring" degan chalg'ituvchi
    // xabar chiqardi.
    const service = new CourierService(mockPrisma('SUSPENDED'));

    await expect(service.setOnline(mockAuth(), true, sufficient)).rejects.toMatchObject({
      code: ErrorCode.FORBIDDEN,
    });
  });
});
