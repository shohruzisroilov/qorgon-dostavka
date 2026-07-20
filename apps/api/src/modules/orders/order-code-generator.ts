import { randomInt } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

const MAX_ATTEMPTS = 10;

/**
 * 6 xonali unique numeric kod (biznes qoida #16).
 *
 * `randomInt(100000, 1000000)` — 100000..999999 oralig'i, ya'ni birinchi
 * raqam hech qachon 0 bo'lmaydi. Bu ataylab: mijoz kodni telefonda
 * aytganda "nol to'rt uch..." deb boshlash chalkashlik tug'diradi, va
 * ba'zi tizimlar boshidagi nolni yo'qotadi.
 *
 * Maydon: 900 000 ta kod. Bu KICHIK, shuning uchun:
 *   1. To'qnashuv ehtimoli real → qayta urinish MAJBURIY
 *   2. Kod SIR EMAS — u faqat identifikator (mijoz do'konga aytadi).
 *      Buyurtmaga kirish huquqi `customerId`/`storeId` bo'yicha
 *      tekshiriladi, kod bo'yicha emas.
 *   3. `GET /orders/by-code/:code` qattiq rate limit bilan himoyalanadi
 *      (aks holda 900k kodni sinab chiqish mumkin bo'lardi).
 */
export function generateOrderCode(): string {
  return String(randomInt(100000, 1000000));
}

/**
 * Bo'sh kod topguncha urinadi.
 *
 * TANLANGAN YONDASHUV: oldindan tekshirish + unique constraint zaxira
 * sifatida. Parallel ikki so'rov bir xil kodni olsa, birinchisi yozadi,
 * ikkinchisi `P2002` oladi va servis qayta urinadi.
 *
 * `tx` majburiy — tekshiruv va yozuv bir tranzaksiyada bo'lishi kerak.
 */
export async function allocateOrderCode(tx: Prisma.TransactionClient): Promise<string> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const code = generateOrderCode();

    const existing = await tx.order.findUnique({
      where: { orderCode: code },
      select: { id: true },
    });

    if (!existing) return code;
  }

  // 900k maydonda 10 marta ketma-ket to'qnashuv — jadval to'lib
  // borayotganini bildiradi (~100k+ faol buyurtma). Bu holatda kod
  // uzunligini oshirish kerak.
  throw new AppError({
    statusCode: 500,
    code: ErrorCode.INTERNAL_ERROR,
    message: 'Buyurtma kodini yaratib bo\'lmadi, qayta urinib ko\'ring',
    internalDetail:
      `${MAX_ATTEMPTS} marta orderCode to'qnashuvi — kod maydoni to'lib bormoqda, ` +
      'uzunlikni oshirish kerak',
  });
}
