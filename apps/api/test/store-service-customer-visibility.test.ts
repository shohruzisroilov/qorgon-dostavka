import { describe, it, expect, vi } from 'vitest';
import { RoleName, StoreStatus } from '@qorgon/types';
import { StoreService } from '../src/modules/stores/store.service';
import { AppError } from '../src/shared/errors/app-error';

/**
 * Mijozga do'kon ro'yxatida YOPIQ do'kon ham ko'rinishi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Ilgari mijoz ro'yxati `status=ACTIVE` VA `isOpen=true` bo'yicha
 *  filtrlanardi — yopiq do'kon ro'yxatdan butunlay yo'qolib qolardi.
 *  Endi mijoz yopiq do'konni ham ko'rishi, faqat tanlay olmasligi
 *  kerak. Ikkita FARQLI narsa aralashtirilmasligi muhim:
 *
 *    `status`  — admin bloklagan/faollashtirgan (doim yashirin bo'lsa
 *                to'g'ri, mijoz buni umuman bilmasligi kerak)
 *    `isOpen`  — do'konchining kunlik "ish/dam" belgisi (mijoz KO'RISHI
 *                kerak, faqat tanlay olmaydi — buyurtma serverda
 *                `assertOrderable` orqali baribir bloklanadi)
 * ══════════════════════════════════════════════════════════════════════
 */

function mockCustomerAuth(): any {
  return {
    userId: 'customer-1',
    activeRole: { role: RoleName.CUSTOMER, neighborhoodId: 'nbhd-1' },
  };
}

function buildService(storeOverrides: Record<string, unknown> = {}) {
  const prisma: any = {
    store: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      findUnique: vi.fn().mockResolvedValue({
        id: 'store-1',
        name: 'Test Store',
        category: null,
        status: StoreStatus.ACTIVE,
        phoneNumber: null,
        address: null,
        neighborhoodId: 'nbhd-1',
        isOpen: false,
        createdAt: new Date(),
        neighborhood: { name: 'Test Mahalla' },
        ...storeOverrides,
      }),
    },
    $transaction: vi.fn().mockImplementation((queries: any[]) => Promise.all(queries)),
  };

  const userService: any = {
    requireCustomerNeighborhood: vi.fn().mockReturnValue('nbhd-1'),
  };

  return { service: new StoreService(prisma, userService, {} as any), prisma };
}

describe('StoreService — mijoz ko\'rinishi', () => {
  it('list() mijoz uchun `isOpen` bo\'yicha FILTRLAMAYDI', async () => {
    const { service, prisma } = buildService();

    await service.list(mockCustomerAuth(), {} as any);

    const whereArg = prisma.store.findMany.mock.calls[0][0].where;
    expect(whereArg.status).toBe(StoreStatus.ACTIVE);
    expect(whereArg).not.toHaveProperty('isOpen');
  });

  it('getById() YOPIQ do\'konni mijozga TOPILDI deb qaytaradi (404 emas)', async () => {
    const { service } = buildService({ isOpen: false });

    const result = await service.getById(mockCustomerAuth(), 'store-1');

    expect(result.isOpen).toBe(false);
  });

  it('getById() BLOKLANGAN do\'konni hali ham 404 qiladi', async () => {
    const { service } = buildService({ status: StoreStatus.INACTIVE, isOpen: true });

    await expect(service.getById(mockCustomerAuth(), 'store-1')).rejects.toThrow(AppError);
  });
});
