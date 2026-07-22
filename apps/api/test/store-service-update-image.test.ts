import { describe, it, expect, vi } from 'vitest';
import { RoleName, StoreStatus } from '@qorgon/types';
import { StoreService } from '../src/modules/stores/store.service';
import { AppError } from '../src/shared/errors/app-error';

/**
 * `StoreService.updateImage()` — qamrov qoidasi `update()` bilan bir xil
 * bo'lishi kerak (SUPER_ADMIN faqat o'z mahallasida), fayl saqlash esa
 * `StoreImageService`ga topshiriladi.
 */

function buildService(overrides: { storeOverrides?: Record<string, unknown> } = {}) {
  const storeRow = {
    id: 'store-1',
    neighborhoodId: 'nbhd-1',
    imageUrl: '/uploads/stores/old.jpg',
    ...overrides.storeOverrides,
  };

  const updatedRow = {
    id: 'store-1',
    name: 'Test Store',
    category: null,
    status: StoreStatus.ACTIVE,
    phoneNumber: null,
    address: null,
    neighborhoodId: 'nbhd-1',
    isOpen: true,
    imageUrl: '/uploads/stores/new.jpg',
    createdAt: new Date(),
  };

  const prisma: any = {
    store: {
      findUnique: vi.fn().mockResolvedValue(storeRow),
      update: vi.fn().mockResolvedValue(updatedRow),
    },
  };

  const storeImageService: any = {
    save: vi.fn().mockResolvedValue('/uploads/stores/new.jpg'),
  };

  const service = new StoreService(prisma, {} as any, storeImageService);
  return { service, prisma, storeImageService };
}

function mockAuth(role: RoleName, neighborhoodId: string | null = 'nbhd-1'): any {
  return { activeRole: { role, neighborhoodId } };
}

describe('StoreService.updateImage', () => {
  it('rasmni saqlaydi va eski URL ni StoreImageService ga uzatadi', async () => {
    const { service, prisma, storeImageService } = buildService();
    const auth = mockAuth(RoleName.ADMIN);

    const result = await service.updateImage(auth, 'store-1', {
      buffer: Buffer.from('x'),
      mimetype: 'image/jpeg',
    });

    expect(storeImageService.save).toHaveBeenCalledWith({
      buffer: Buffer.from('x'),
      mimetype: 'image/jpeg',
      previousImageUrl: '/uploads/stores/old.jpg',
    });
    expect(prisma.store.update).toHaveBeenCalledWith({
      where: { id: 'store-1' },
      data: { imageUrl: '/uploads/stores/new.jpg' },
    });
    expect(result.imageUrl).toBe('/uploads/stores/new.jpg');
  });

  it('mavjud bo\'lmagan do\'kon uchun 404', async () => {
    const { service, prisma } = buildService();
    prisma.store.findUnique.mockResolvedValue(null);

    await expect(
      service.updateImage(mockAuth(RoleName.ADMIN), 'store-1', {
        buffer: Buffer.from('x'),
        mimetype: 'image/jpeg',
      }),
    ).rejects.toThrow(AppError);
  });

  it('SUPER_ADMIN boshqa mahalladagi do\'konga yuklay olmaydi', async () => {
    const { service } = buildService();
    const auth = mockAuth(RoleName.SUPER_ADMIN, 'boshqa-mahalla');

    await expect(
      service.updateImage(auth, 'store-1', { buffer: Buffer.from('x'), mimetype: 'image/jpeg' }),
    ).rejects.toThrow(AppError);
  });

  it('CUSTOMER/STORE_OWNER rasm yuklay olmaydi', async () => {
    const { service } = buildService();

    await expect(
      service.updateImage(mockAuth(RoleName.STORE_OWNER), 'store-1', {
        buffer: Buffer.from('x'),
        mimetype: 'image/jpeg',
      }),
    ).rejects.toThrow(AppError);
  });
});
