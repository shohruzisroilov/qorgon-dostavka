import type { PrismaClient } from '@prisma/client';
import { RoleName } from '@qorgon/types';

/**
 * "Bu odamga bot xabari yetib boradimi?" — holatini saqlaydi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu alohida bilim sifatida kerak
 *
 *  Do'konchi botni bloklab qo'ysa yoki umuman `/start` bosmagan bo'lsa,
 *  har bir "yangi buyurtma" push'i 403 bilan qaytadi. Buyurtma esa
 *  yaratilaveradi va do'kon oldida javobsiz turaveradi — hech kim
 *  sababini bilmaydi. Do'konchi "signal chalinmadi" deydi, admin
 *  "buyurtma yubordik-ku" deydi, ikkalasi ham haq.
 *
 *  Shu holat DB'da yozilib turgani uchun endi admin panelida
 *  ko'rinadi va telefon qilib aytish mumkin: "botni blokdan chiqaring".
 *
 *  Ikki manbadan to'ldiriladi:
 *    1. Yuborish natijasi (403 / "chat not found") — `TelegramBotService`;
 *    2. `my_chat_member` webhook'i — foydalanuvchi bloklagan/ochgan
 *       payt Telegram O'ZI xabar beradi, biz push yuborishimizni
 *       kutmasdan.
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * Bir jarayon ichida "aloqasi joyida" deb tasdiqlangan chat'lar.
 *
 * Muvaffaqiyatli har bir push'da DB'ga yozish so'rovi yuborish ortiqcha
 * bo'lardi: eslatma vazifasi javobsiz buyurtma uchun har daqiqada push
 * yuboradi. Birinchi muvaffaqiyat belgini tozalaydi, keyingilari uchun
 * qiladigan ish yo'q. Blok qaytadan qo'yilsa, chat bu ro'yxatdan
 * chiqariladi va navbatdagi muvaffaqiyat yana DB'ga yetib boradi.
 */
const CONFIRMED_CACHE_LIMIT = 10_000;

export interface UnreachableUserDto {
  userId: string;
  fullName: string;
  phoneNumber: string | null;
  telegramUsername: string | null;
  role: RoleName | null;
  /** Do'kon egasida — do'kon nomi, kuryerda — yo'q. */
  storeName: string | null;
  courierName: string | null;
  neighborhoodName: string | null;
  unreachableAt: string;
  reason: string | null;
}

export class TelegramReachabilityService {
  private readonly confirmedReachable = new Set<number>();

  constructor(private readonly prisma: PrismaClient) {}

  /**
   * "Push yetib bormayapti" deb belgilaydi.
   *
   * Vaqt faqat BIRINCHI marta yoziladi: admin "qachondan beri" degan
   * savolga javob olishi kerak, har urinishda yangilansa bu ma'lumot
   * yo'qolardi. Sabab esa har safar yangilanadi — oxirgi holat aniqroq.
   */
  async markUnreachable(chatId: number, reason: string | null): Promise<void> {
    this.confirmedReachable.delete(chatId);

    const telegramId = BigInt(chatId);
    const trimmed = reason?.slice(0, 300) ?? null;

    const first = await this.prisma.user.updateMany({
      where: { telegramId, telegramUnreachableAt: null },
      data: { telegramUnreachableAt: new Date(), telegramUnreachableReason: trimmed },
    });

    // Allaqachon belgilangan — faqat sababni yangilaymiz.
    if (first.count === 0) {
      await this.prisma.user.updateMany({
        where: { telegramId },
        data: { telegramUnreachableReason: trimmed },
      });
    }
  }

  /**
   * Aloqa tiklandi — belgini olib tashlaydi.
   *
   * `where` da `not: null` sharti bor: aloqasi joyida bo'lgan
   * foydalanuvchida bu HECH QANDAY yozuv qilmaydi, faqat indeks
   * bo'yicha o'qish bo'ladi.
   */
  async markReachable(chatId: number): Promise<void> {
    if (this.confirmedReachable.has(chatId)) return;

    // Cheksiz o'smasin — chegaraga yetganda butunlay tozalaymiz.
    // Eng yomon holat: keyingi push'da bitta ortiqcha so'rov.
    if (this.confirmedReachable.size >= CONFIRMED_CACHE_LIMIT) {
      this.confirmedReachable.clear();
    }
    this.confirmedReachable.add(chatId);

    await this.prisma.user.updateMany({
      where: { telegramId: BigInt(chatId), telegramUnreachableAt: { not: null } },
      data: { telegramUnreachableAt: null, telegramUnreachableReason: null },
    });
  }

  /**
   * Push olmayotganlar ro'yxati — admin paneli uchun.
   *
   * `neighborhoodId` berilsa (SUPER_ADMIN), faqat o'sha mahalladagilar.
   * Mijozlar ham chiqadi, lekin eng muhimi — do'konchi va kuryer:
   * ular push'ga qarab ishlaydi.
   */
  async listUnreachable(neighborhoodId?: string): Promise<UnreachableUserDto[]> {
    const users = await this.prisma.user.findMany({
      where: {
        telegramUnreachableAt: { not: null },
        isBlocked: false,
        ...(neighborhoodId ? { userRole: { neighborhoodId } } : {}),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phoneNumber: true,
        telegramUsername: true,
        telegramUnreachableAt: true,
        telegramUnreachableReason: true,
        userRole: {
          select: {
            role: { select: { name: true } },
            store: { select: { name: true } },
            courier: { select: { fullName: true } },
            neighborhood: { select: { name: true } },
          },
        },
      },
      // Eng uzoq vaqtdan beri uzilib qolgani eng yuqorida — u eng ko'p
      // buyurtmani boy bergan bo'lishi mumkin.
      orderBy: { telegramUnreachableAt: 'asc' },
      take: 200,
    });

    return users.map((u) => ({
      userId: u.id,
      fullName: `${u.firstName} ${u.lastName ?? ''}`.trim(),
      phoneNumber: u.phoneNumber,
      telegramUsername: u.telegramUsername,
      role: (u.userRole?.role.name as RoleName | undefined) ?? null,
      storeName: u.userRole?.store?.name ?? null,
      courierName: u.userRole?.courier?.fullName ?? null,
      neighborhoodName: u.userRole?.neighborhood?.name ?? null,
      // `where` filtri `not: null` — bu yerda qiymat albatta bor.
      unreachableAt: u.telegramUnreachableAt!.toISOString(),
      reason: u.telegramUnreachableReason,
    }));
  }
}
