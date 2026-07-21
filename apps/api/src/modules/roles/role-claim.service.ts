import type { PrismaClient } from '@prisma/client';
import { RoleName, UserRoleStatus } from '@qorgon/types';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { IdentityService } from '../auth/identity.service';

/**
 * Telefon raqami bo'yicha rolni biriktirish.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Muammo: SUPER_ADMIN kuryerni odam kelishidan OLDIN qo'shadi
 *
 *  SUPER_ADMIN admin panelida `Courier` yozuvini yaratganda, o'sha odam
 *  hali Mini App'ga kirmagan bo'lishi mumkin — ya'ni uning `User`
 *  yozuvi yo'q va rol biriktiradigan joy ham yo'q.
 *
 *  Yechim: `Courier`/`Store` yozuvi telefon raqami bilan yaratiladi.
 *  Odam Mini App'ga kirganda avval CUSTOMER bo'ladi; profilida
 *  telefonini saqlagach, shu servis o'sha raqamli, hali hech kimga
 *  biriktirilmagan yozuvni topadi va uning CUSTOMER rolini
 *  COURIER/STORE_OWNER ga ALMASHTIRADI.
 * ══════════════════════════════════════════════════════════════════════
 *
 * ⚠️ MA'LUM CHEKLOV — telefon TASDIQLANMAGAN
 *
 * Hozir raqam profil formasidan qo'lda kiritiladi. Ya'ni birovning
 * raqamini bilgan odam uning rolini egallab olishi mumkin. Buni yopish
 * uchun Telegram `requestContact()` orqali tasdiqlangan raqam kerak:
 * `User.phoneVerifiedAt` maydoni qo'shilib, quyidagi `claimByPhone`
 * boshida shu maydon tekshirilsa — teshik yopiladi va boshqa hech
 * qayerni o'zgartirish kerak bo'lmaydi.
 */
export class RoleClaimService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly identityService: IdentityService,
  ) {}

  /**
   * Foydalanuvchi telefonini saqlaganda chaqiriladi.
   *
   * Hech narsa topilmasa — jimgina `false`. Bu XATO EMAS: odamlarning
   * aksariyati oddiy mijoz bo'lib qolaveradi va ular uchun bu oddiy
   * holat.
   *
   * @returns rol o'zgargan bo'lsa `true`
   */
  async claimByPhone(userId: string, phoneNumber: string): Promise<boolean> {
    const current = await this.prisma.userRole.findUnique({
      where: { userId },
      select: { id: true, role: { select: { name: true } } },
    });

    // FAQAT CUSTOMER rolini almashtramiz.
    //
    // Aks holda ADMIN yoki SUPER_ADMIN o'z telefonini kiritganda, o'sha
    // raqam biror kuryer yozuvida ham uchrasa, u jimgina huquqini
    // yo'qotib qo'yardi. Rolni pasaytirish HECH QACHON avtomatik sodir
    // bo'lmasligi kerak — buni faqat odam qila oladi.
    if (!current || current.role.name !== RoleName.CUSTOMER) return false;

    const [courier, store] = await Promise.all([
      this.prisma.courier.findFirst({
        // `userRole: null` — bu yozuv hali hech kimga biriktirilmagan.
        // Busiz ikkinchi odam xuddi shu raqamni kiritib, kuryerni
        // birinchisidan tortib olardi.
        where: { phoneNumber, userRole: null },
        select: { id: true, neighborhoodId: true },
      }),
      this.prisma.store.findFirst({
        where: { phoneNumber, ownerUserRole: null },
        select: { id: true, neighborhoodId: true },
      }),
    ]);

    // Bir raqam ham do'konga, ham kuryerga tegishli bo'lsa — bu ma'lumot
    // xatosi. Tanlab olish o'rniga ochiq to'xtaymiz: "avtomatik ravishda
    // noto'g'ri rol berish" eng yomon natija bo'lardi.
    if (courier && store) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.CONFLICT,
        message:
          'Bu raqam bir vaqtda kuryer va do\'konga biriktirilgan. Administrator bilan bog\'laning.',
        internalDetail: `phone=${phoneNumber} courier=${courier.id} store=${store.id}`,
      });
    }

    if (!courier && !store) return false;

    const target = courier
      ? { roleName: RoleName.COURIER, neighborhoodId: courier.neighborhoodId, courierId: courier.id, storeId: null }
      : { roleName: RoleName.STORE_OWNER, neighborhoodId: store!.neighborhoodId, courierId: null, storeId: store!.id };

    const role = await this.prisma.role.findUnique({
      where: { name: target.roleName },
      select: { id: true },
    });

    if (!role) {
      throw new AppError({
        statusCode: 500,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Tizim sozlanmagan',
        internalDetail: `${target.roleName} roli Role jadvalida yo'q — seed bajarilmagan`,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      // Yangi qator EMAS, mavjudini yangilaymiz — `UserRole.userId`
      // unique, ya'ni ikkinchi qator baribir o'tmasdi.
      await tx.userRole.update({
        where: { id: current.id },
        data: {
          roleId: role.id,
          neighborhoodId: target.neighborhoodId,
          courierId: target.courierId,
          storeId: target.storeId,
          status: UserRoleStatus.ACTIVE,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'ROLE_CLAIMED_BY_PHONE',
          entityType: 'UserRole',
          entityId: current.id,
          neighborhoodId: target.neighborhoodId,
          metadata: {
            fromRole: RoleName.CUSTOMER,
            toRole: target.roleName,
            courierId: target.courierId,
            storeId: target.storeId,
          },
        },
      });
    });

    // Cache'ni tozalash SHART — aks holda foydalanuvchi TTL tugaguncha
    // (5 daq) hali ham CUSTOMER interfeysini ko'rib turadi.
    await this.identityService.invalidate(userId);

    return true;
  }
}
