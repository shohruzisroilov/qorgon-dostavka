import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodIssue } from 'zod';
import { Prisma } from '@prisma/client';
import { AppError, ErrorCode } from './app-error';

/**
 * ZodError'ni STRUKTURA bo'yicha aniqlaymiz, `instanceof` bilan emas.
 *
 * Nega: `instanceof` klass identifikatoriga tayanadi. Zod'ning bir xil
 * versiyasi ham turli modul yo'llari orqali yuklanganda (zod 3.25+ ichki
 * `v3`/`v4` subpath'lari, yoki CJS/ESM dual-package holati) ikkita alohida
 * `ZodError` klassi paydo bo'ladi. Schema `@qorgon/shared`da parse qilinib,
 * xato shu yerda ushlanganda `instanceof` `false` qaytaradi va validatsiya
 * xatosi 400 o'rniga 500 bo'lib chiqadi.
 *
 * Bu amalda sodir bo'lgan xato edi — e2e test uni ushladi.
 */
function isZodError(error: unknown): error is { name: string; issues: ZodIssue[] } {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'ZodError' &&
    Array.isArray((error as { issues?: unknown }).issues)
  );
}

/**
 * Markazlashgan xato handler.
 *
 * XAVFSIZLIK TAMOYILI: client'ga faqat `code` va oldindan yozilgan `message`
 * boradi. `internalDetail`, stack trace, Prisma xato matnlari — HECH QACHON
 * javobga tushmaydi (ular DB strukturasi, fayl yo'llari va ichki mantiq
 * haqida ma'lumot sizdiradi). Bularning barchasi faqat server log'iga yoziladi.
 */
export function registerErrorHandler(fastify: FastifyInstance): void {
  fastify.setErrorHandler((error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    // ── Bizning xatolarimiz ────────────────────────────────────────
    if (error instanceof AppError) {
      // 4xx — kutilgan holat (warn), 5xx — kutilmagan (error).
      const logLevel = error.statusCode >= 500 ? 'error' : 'warn';

      request.log[logLevel](
        {
          code: error.code,
          statusCode: error.statusCode,
          // Aynan shu maydon incident tekshiruvida eng foydali bo'ladi.
          internalDetail: error.internalDetail,
          userId: request.auth?.userId,
          activeRole: request.auth?.activeRole.role,
          path: request.url,
        },
        error.message,
      );

      return reply.code(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      });
    }

    // ── Zod validatsiya xatolari ───────────────────────────────────
    if (isZodError(error)) {
      return reply.code(400).send({
        error: {
          code: ErrorCode.VALIDATION_ERROR,
          message: 'So\'rov ma\'lumotlari noto\'g\'ri',
          details: error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
    }

    // ── Prisma xatolari ────────────────────────────────────────────
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      request.log.error(
        { prismaCode: error.code, meta: error.meta, path: request.url },
        'Prisma xatosi',
      );

      if (error.code === 'P2002') {
        return reply.code(409).send({
          error: { code: ErrorCode.CONFLICT, message: 'Bunday yozuv allaqachon mavjud' },
        });
      }
      if (error.code === 'P2025') {
        return reply.code(404).send({
          error: { code: ErrorCode.NOT_FOUND, message: 'Yozuv topilmadi' },
        });
      }

      // Boshqa Prisma xatolari — ichki xato sifatida, tafsilotsiz.
      return reply.code(500).send({
        error: { code: ErrorCode.INTERNAL_ERROR, message: 'Ichki xatolik yuz berdi' },
      });
    }

    // ── Fastify rate limit ─────────────────────────────────────────
    if (error.statusCode === 429) {
      return reply.code(429).send({
        error: {
          code: ErrorCode.RATE_LIMITED,
          message: 'Juda ko\'p so\'rov. Biroz kuting.',
        },
      });
    }

    // ── Kutilmagan xatolar ─────────────────────────────────────────
    request.log.error({ err: error, path: request.url }, 'Kutilmagan xato');

    return reply.code(error.statusCode ?? 500).send({
      error: { code: ErrorCode.INTERNAL_ERROR, message: 'Ichki xatolik yuz berdi' },
    });
  });
}
