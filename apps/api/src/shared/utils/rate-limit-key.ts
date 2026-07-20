import { createHash } from 'node:crypto';
import type { FastifyRequest } from 'fastify';

/**
 * Rate limit kaliti: autentifikatsiyalangan so'rovlar uchun SESSIYA bo'yicha,
 * aks holda IP bo'yicha.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  NEGA FAQAT IP YETARLI EMAS
 *
 *  O'zbekistonda mobil operatorlar CGNAT ishlatadi — minglab abonent
 *  bitta tashqi IP orqali chiqadi. Telegram Mini App esa asosan
 *  telefondan ochiladi.
 *
 *  IP bo'yicha kalitlangan qattiq limit (masalan redeem uchun 5/min)
 *  amalda shuni anglatadi: bitta operator abonenti kodini kiritsa,
 *  o'sha operatordagi boshqa foydalanuvchilar bloklanadi. Ya'ni bu
 *  xavfsizlik chorasi qonuniy foydalanuvchilarga qarshi ishlaydi.
 *
 *  Sessiya bo'yicha kalitlash bu muammoni yechadi va brute-force
 *  himoyasini KUCHAYTIRADI ham: hujumchi yangi byudjet olish uchun
 *  yangi token kerak, u esa `/auth/telegram` orqali (o'zi IP bo'yicha
 *  10/min cheklangan) haqiqiy Telegram imzosi bilan olinadi.
 * ══════════════════════════════════════════════════════════════════════
 *
 * Diqqat: bu `onRequest` bosqichida ishlaydi, ya'ni `requireAuth`dan
 * OLDIN. Shuning uchun token TEKSHIRILMAYDI — faqat uning hash'i kalit
 * sifatida ishlatiladi. Yaroqsiz token ham o'z byudjetiga ega bo'ladi,
 * lekin u baribir `requireAuth`da 401 oladi.
 */
export function sessionOrIpKey(request: FastifyRequest): string {
  const header = request.headers.authorization;

  if (header?.toLowerCase().startsWith('bearer ')) {
    const token = header.slice(7);
    if (token.length > 0) {
      // Token'ning o'zi EMAS, hash'i — u Redis'da saqlanadi va log'ga
      // tushishi mumkin.
      const hash = createHash('sha256').update(token).digest('hex').slice(0, 24);
      return `s:${hash}`;
    }
  }

  return `ip:${request.ip}`;
}
