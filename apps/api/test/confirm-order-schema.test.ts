import { describe, it, expect } from 'vitest';
import { confirmOrderSchema, createOrderSchema } from '@qorgon/shared';

/**
 * Do'konchi tasdiqlashi va mijoz buyurtmasi sxemalari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Oqim telefon qo'ng'irog'iga tayanadi: do'konchi narxni ilovaga
 *  kiritmaydi, mijoz manzilni yozmaydi. UI shunga moslashtirilgan,
 *  lekin server sxemasi eskicha `subtotalAmount > 0` ni talab qilib
 *  qolgan edi — natijada "Qabul qilish" har safar 400 qaytarardi va
 *  ekranda "Ma'lumotlarni yuklab bo'lmadi" chiqardi.
 *
 *  Bu xato tipda ko'rinmaydi (ikkala tomon ham `string`) va faqat
 *  ishlatilganda bilinadi, shuning uchun sxema qoidalari shu yerda
 *  mahkamlangan.
 * ══════════════════════════════════════════════════════════════════════
 */

describe('confirmOrderSchema — narx telefonda kelishiladi', () => {
  it('nol summani QABUL QILADI (odatiy holat)', () => {
    const parsed = confirmOrderSchema.parse({ subtotalAmount: '0', deliveryFee: '0' });
    expect(parsed).toEqual({ subtotalAmount: '0', deliveryFee: '0' });
  });

  it('summasiz yuborilsa ham ishlaydi — ikkalasi ham 0 ga tushadi', () => {
    expect(confirmOrderSchema.parse({})).toEqual({
      subtotalAmount: '0',
      deliveryFee: '0',
    });
  });

  it('nol bo\'lmagan summa hali ham qo\'llab-quvvatlanadi', () => {
    const parsed = confirmOrderSchema.parse({ subtotalAmount: '15000.50', deliveryFee: '5000' });
    expect(parsed.subtotalAmount).toBe('15000.50');
    expect(parsed.deliveryFee).toBe('5000');
  });

  it('son bo\'lmagan qiymatni RAD ETADI', () => {
    expect(() => confirmOrderSchema.parse({ subtotalAmount: 'bepul' })).toThrow();
    expect(() => confirmOrderSchema.parse({ subtotalAmount: '-100' })).toThrow();
  });
});

describe('createOrderSchema — manzil ixtiyoriy', () => {
  const storeId = '11111111-1111-4111-8111-111111111111';

  it('faqat do\'kon bilan buyurtma berish mumkin', () => {
    expect(() => createOrderSchema.parse({ storeId })).not.toThrow();
  });

  it('manzil berilsa saqlanadi', () => {
    const parsed = createOrderSchema.parse({ storeId, deliveryAddress: 'Navoiy 12-uy' });
    expect(parsed.deliveryAddress).toBe('Navoiy 12-uy');
  });
});
