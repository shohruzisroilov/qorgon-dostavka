import { RoleName } from '@qorgon/types';

/**
 * Auditoriya kaliti — "bu event kimga tegishli" savolining yagona javobi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega string kalit, `if` zanjiri emas:
 *
 *  "Foydalanuvchi faqat o'ziga tegishli event'larni olishi kerak" —
 *  bu talab har bir emit joyida qo'lda `if` bilan tekshirilsa, bitta
 *  unutilgan shart mijoz telefonini begona kuryerga yuboradi.
 *
 *  Shuning uchun yo'naltirish IKKI tomondan ham SHU funksiyalar orqali
 *  hisoblanadi:
 *    - ulanish ro'yxatdan o'tganda — `keysForConnection` (kim nimani
 *      eshitishga haqli)
 *    - event chiqarilganda — `Audience.*` (bu event kimga atalgan)
 *
 *  Ikkalasi bir xil kalit fazosida ishlagani uchun, mos kelmagan event
 *  hech qachon yetib bormaydi — filtrlash unutilishi mumkin bo'lgan
 *  joy umuman qolmaydi.
 * ══════════════════════════════════════════════════════════════════════
 */

export type AudienceKey = string;

export const Audience = {
  /**
   * Aniq foydalanuvchi, ANIQ rolda.
   *
   * Rol kalitning bir qismi: bitta odam ham mijoz, ham do'konchi bo'lishi
   * mumkin. Mijoz sifatida ulanganda do'kon event'larini olmasligi kerak.
   */
  user: (userId: string, role: RoleName | string): AudienceKey => `user:${userId}:${role}`,
  store: (storeId: string): AudienceKey => `store:${storeId}`,
  courier: (courierId: string): AudienceKey => `courier:${courierId}`,
  /**
   * Mahalladagi BARCHA kuryerlar — takliflar hovuzi (pool).
   *
   * Buyurtmaga xos kanal EMAS: bittasi taklifni qabul qilganda
   * qolganlarga "ro'yxatni yangila" signali shu kanal orqali boradi.
   * Payload'da hech qanday maxfiy ma'lumot yuborilmaydi.
   */
  courierPool: (neighborhoodId: string): AudienceKey => `courier-pool:${neighborhoodId}`,
  /** Mahalla super-adminlari. */
  neighborhood: (neighborhoodId: string): AudienceKey => `neighborhood:${neighborhoodId}`,
  /** Global adminlar. */
  admins: (): AudienceKey => 'role:ADMIN',
} as const;

export interface ConnectionIdentity {
  userId: string;
  role: RoleName | string;
  courierId: string | null;
  storeId: string | null;
  neighborhoodId: string | null;
}

/**
 * Ulanish qaysi kalitlarga obuna bo'ladi.
 *
 * DIQQAT: bu ro'yxat FAQAT server tomonda, tasdiqlangan identity'dan
 * hosil qilinadi. Client hech qachon "menga shu kanalni bering" deb
 * so'ray olmaydi — aks holda istalgan kuryer `store:<begona-id>` ga
 * obuna bo'lib, boshqa do'konning barcha buyurtmalarini kuzatardi.
 */
export function keysForConnection(identity: ConnectionIdentity): Set<AudienceKey> {
  const keys = new Set<AudienceKey>();

  keys.add(Audience.user(identity.userId, identity.role));

  // Har bir bog'lanish faqat SHU rol faol bo'lganda qo'shiladi.
  // Do'konchi roli bilan ulangan odam kuryer oqimini ko'rmaydi.
  if (identity.role === RoleName.STORE_OWNER && identity.storeId) {
    keys.add(Audience.store(identity.storeId));
  }

  if (identity.role === RoleName.COURIER && identity.courierId) {
    keys.add(Audience.courier(identity.courierId));
    // O'z mahallasidagi takliflar hovuzi — bittasi qabul qilganda
    // ro'yxatni yangilash signalini olish uchun. Mahallasiz kuryer
    // (kamdan-kam) hovuzga kirmaydi.
    if (identity.neighborhoodId) {
      keys.add(Audience.courierPool(identity.neighborhoodId));
    }
  }

  if (identity.role === RoleName.SUPER_ADMIN && identity.neighborhoodId) {
    keys.add(Audience.neighborhood(identity.neighborhoodId));
  }

  if (identity.role === RoleName.ADMIN) {
    keys.add(Audience.admins());
  }

  return keys;
}
