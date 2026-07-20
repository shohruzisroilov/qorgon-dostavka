import type {
  RoleName as PrismaRoleName,
  UserRoleStatus as PrismaUserRoleStatus,
  OrderStatus as PrismaOrderStatus,
  StoreStatus as PrismaStoreStatus,
  InviteCodeType as PrismaInviteCodeType,
  InviteCodeStatus as PrismaInviteCodeStatus,
} from '@prisma/client';
import type {
  RoleName,
  UserRoleStatus,
  OrderStatus,
  StoreStatus,
  InviteCodeType,
  InviteCodeStatus,
} from '@qorgon/types';

/**
 * Compile-time kafolat: `@qorgon/types` enum'lari Prisma enum'lari bilan
 * AYNAN mos.
 *
 * Nega kerak: `@qorgon/types` frontend'da ishlatilishi uchun Prisma'dan
 * mustaqil e'lon qilingan. Agar kimdir `schema.prisma`ga yangi rol qo'shsa
 * (masalan `DISPATCHER`), lekin `@qorgon/types`ni yangilashni unutsa —
 * tiplar jimgina ajralib ketadi va `ROLE_PERMISSIONS` xaritasida yangi rol
 * uchun ruxsat bo'lmay qoladi.
 *
 * Quyidagi ikki tomonlama `extends` tekshiruvi shu holatda BUILD'ni
 * sindiradi, ya'ni xato production'ga yetib bormaydi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega ro'yxat kengaytirildi
 *
 *  Ilgari bu yerda faqat `RoleName` va `UserRoleStatus` bor edi.
 *  `OrderStatus` qamrab olinmagani uchun quyidagi holat yuzaga keldi:
 *  `schema.prisma` dagi `OrderStatus` 14 qiymatdan 8 qiymatga qayta
 *  yozildi, `@qorgon/types` ham yangilandi — lekin migratsiya
 *  yaratilmadi. Ikkala TypeScript tarafi o'zaro mos edi, shuning uchun
 *  build o'tdi; baza esa eski enum bilan qoldi va statusga tegadigan
 *  har bir so'rov runtime'da yiqildi.
 *
 *  DIQQAT — bu tekshiruv nimani QAMRAMAYDI: u `schema.prisma` bilan
 *  `@qorgon/types` ni solishtiradi, BAZA bilan emas. Prisma tiplari
 *  sxemadan generatsiya qilinadi, migratsiyalardan emas. Ya'ni sxema
 *  va baza ajralib ketishi bu yerda ko'rinmaydi — buning uchun CI'da
 *  alohida qadam kerak:
 *
 *      prisma migrate diff \
 *        --from-schema-datasource prisma/schema.prisma \
 *        --to-schema-datamodel   prisma/schema.prisma \
 *        --exit-code
 * ══════════════════════════════════════════════════════════════════════
 */
type AssertEqual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

// Har biri `true` bo'lishi kerak. Enum'lar ajralsa — TS xatosi.
const _roleNameParity: AssertEqual<RoleName, PrismaRoleName> = true;
const _userRoleStatusParity: AssertEqual<UserRoleStatus, PrismaUserRoleStatus> = true;
const _orderStatusParity: AssertEqual<OrderStatus, PrismaOrderStatus> = true;
const _storeStatusParity: AssertEqual<StoreStatus, PrismaStoreStatus> = true;
const _inviteCodeTypeParity: AssertEqual<InviteCodeType, PrismaInviteCodeType> = true;
const _inviteCodeStatusParity: AssertEqual<InviteCodeStatus, PrismaInviteCodeStatus> = true;

// Tree-shaking uchun: bu konstantalar runtime'da hech qayerda ishlatilmaydi.
void _roleNameParity;
void _userRoleStatusParity;
void _orderStatusParity;
void _storeStatusParity;
void _inviteCodeTypeParity;
void _inviteCodeStatusParity;
