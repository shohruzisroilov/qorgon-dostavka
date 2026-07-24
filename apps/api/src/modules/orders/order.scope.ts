import { Prisma } from '@prisma/client';
import { ACTIVE_ORDER_STATUSES, OrderStatus, RoleName, type AuthContext } from '@qorgon/types';
import type { ListOrdersQuery } from '@qorgon/shared';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

/**
 * Buyurtmalarga kirish qamrovi — kim nimani ko'ra oladi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega alohida modulda
 *
 *  Bu fayldagi ikki funksiya butun modulning ENG XAVFLI joyi: ular
 *  buzilsa, mijoz boshqa mijozning buyurtmalarini ro'yxatlab oladi
 *  yoki begona buyurtmani ochadi.
 *
 *  1000 qatorli servis ichida ular boshqa mantiq orasida ko'zdan
 *  yashirinardi. Alohida faylda ular ko'rinadi, alohida o'qiladi va
 *  alohida test qilinadi.
 *
 *  Ikkalasi ham SOF funksiya — hech qanday bog'liqlik, DB yoki holat
 *  yo'q. Shuning uchun ularni ko'chirish servisning tashqi
 *  interfeysiga umuman tegmaydi.
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * Rolga qarab majburiy filtr.
 *
 * Filtr SERVERDA qo'yiladi — client `customerId` yuborsa ham
 * e'tiborsiz qoldiriladi. Busiz mijoz boshqa mijozning buyurtmalarini
 * ro'yxatlab olishi mumkin edi.
 */
export function buildScopedWhere(
  auth: AuthContext,
  query: ListOrdersQuery,
  opts?: {
    /**
     * Kuryerda allaqachon faol buyurtma bormi. `true` bo'lsa — kuryerga
     * yangi takliflar (COURIER_SEARCHING) KO'RSATILMAYDI: bir vaqtda
     * faqat bitta buyurtma. U faqat o'z buyurtmalarini ko'radi;
     * joriysini yakunlagach takliflar avtomatik qaytadi.
     *
     * DB'ga bog'liq qiymat, shuning uchun bu SOF funksiyaga tashqaridan
     * (chaqiruvchi servis hisoblab) beriladi.
     */
    courierHasActiveOrder?: boolean;
  },
): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = {};
  const role = auth.activeRole.role;

  switch (role) {
    case RoleName.CUSTOMER:
      where.customerId = auth.userId;
      break;

    case RoleName.STORE_OWNER: {
      const storeId = auth.activeRole.storeId;
      if (!storeId) {
        throw AppError.forbidden(
          ErrorCode.OUT_OF_SCOPE,
          'Rolingiz do\'konga bog\'lanmagan',
          `user=${auth.userId}`,
        );
      }
      where.storeId = storeId;
      break;
    }

    case RoleName.COURIER: {
      const courierId = auth.activeRole.courierId;
      const nb = auth.activeRole.neighborhoodId;
      if (!courierId) {
        throw AppError.forbidden(
          ErrorCode.OUT_OF_SCOPE,
          'Rolingiz kuryerga bog\'lanmagan',
          `user=${auth.userId}`,
        );
      }
      if (opts?.courierHasActiveOrder) {
        // Band kuryer — faqat o'z buyurtmalarini ko'radi. Yangi
        // takliflar unga umuman tushmaydi (ovoz ham chiqmaydi):
        // avval joriysini yakunlaydi, keyin takliflar qaytadi.
        where.courierId = courierId;
      } else {
        where.OR = [
          { courierId },
          {
            status: OrderStatus.COURIER_SEARCHING,
            ...(nb ? { neighborhoodId: nb } : {}),
          },
        ];
      }
      break;
    }

    case RoleName.SUPER_ADMIN: {
      const nb = auth.activeRole.neighborhoodId;
      if (!nb) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz mahallaga bog\'lanmagan');
      }
      where.neighborhoodId = nb;
      if (query.storeId) where.storeId = query.storeId;
      if (query.courierId) where.courierId = query.courierId;
      break;
    }

    case RoleName.ADMIN:
      if (query.neighborhoodId) where.neighborhoodId = query.neighborhoodId;
      if (query.storeId) where.storeId = query.storeId;
      if (query.courierId) where.courierId = query.courierId;
      break;
  }

  if (query.active === true) {
    where.status = { in: ACTIVE_ORDER_STATUSES as OrderStatus[] };
  } else if (query.status) {
    where.status = query.status as OrderStatus;
  }

  if (query.from || query.to) {
    where.createdAt = {
      ...(query.from ? { gte: query.from } : {}),
      ...(query.to ? { lte: query.to } : {}),
    };
  }

  /**
   * Qidiruv — buyurtma kodi yoki mijoz ismi bo'yicha.
   *
   * DIQQAT: `where` ga QO'SHILADI, uni almashtirmaydi. Qamrov
   * shartlari (`customerId`, `storeId`, `neighborhoodId`) yuqorida
   * o'rnatilgan va ular saqlanishi SHART — aks holda qidiruv orqali
   * begona mahalladagi buyurtmani topib olish mumkin bo'lardi.
   */
  if (query.search) {
    const searchOr: Prisma.OrderWhereInput[] = [
      { orderCode: { startsWith: query.search } },
      { customer: { firstName: { contains: query.search, mode: 'insensitive' } } },
      { customer: { phoneNumber: { contains: query.search } } },
    ];

    // DIQQAT: ba'zi rollarda (COURIER) qamrov `where.OR` orqali beriladi.
    // Qidiruvni to'g'ridan-to'g'ri `where.OR` ga yozsak, u qamrovni
    // ALMASHTIRIB yuboradi va kuryer begona mahalladagi buyurtmalarni
    // ko'rib qoladi. Shuning uchun qamrov OR'i bilan qidiruv OR'ini AND
    // orqali birlashtiramiz — ikkalasi ham bajarilishi shart.
    if (where.OR) {
      where.AND = [{ OR: where.OR }, { OR: searchOr }];
      delete where.OR;
    } else {
      where.OR = searchOr;
    }
  }

  return where;
}

/** Bitta buyurtmani ID bo'yicha so'rashda egalik tekshiruvi (IDOR himoyasi). */
export function assertCanView(
  auth: AuthContext,
  order: {
    customerId: string;
    storeId: string;
    courierId: string | null;
    neighborhoodId: string;
  },
): void {
  const role = auth.activeRole.role;

  const allowed =
    (role === RoleName.CUSTOMER && order.customerId === auth.userId) ||
    (role === RoleName.STORE_OWNER && order.storeId === auth.activeRole.storeId) ||
    (role === RoleName.COURIER &&
      (order.courierId === auth.activeRole.courierId ||
        (order.courierId === null && order.neighborhoodId === auth.activeRole.neighborhoodId))) ||
    (role === RoleName.SUPER_ADMIN &&
      order.neighborhoodId === auth.activeRole.neighborhoodId) ||
    role === RoleName.ADMIN;

  if (!allowed) {
    // 404 — buyurtma MAVJUDLIGINI ham tasdiqlamaymiz. 403 qaytarilsa,
    // hujumchi ID'larni sinab ko'rib qaysi buyurtmalar borligini
    // aniqlab olardi.
    throw AppError.notFound('Buyurtma topilmadi');
  }
}
