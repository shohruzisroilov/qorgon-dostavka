import { z } from 'zod';
import { InviteCodeType, InviteCodeStatus } from '@qorgon/types';
import { paginationQuerySchema } from './pagination.schema';

/** Kod alifbosi — `code-generator.ts` bilan bir xil bo'lishi SHART. */
export const INVITE_CODE_LENGTH = 8;
export const INVITE_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;

/**
 * Kod yaratish.
 *
 * `storeId` va `courierId` XOR: aynan bittasi berilishi kerak va u `type`ga
 * mos bo'lishi shart. Bu qoida DB'da ham CHECK constraint bilan takrorlangan
 * (`invite_code_type_matches_target`) — ikki qatlamli himoya.
 */
export const createInviteCodeSchema = z
  .object({
    type: z.enum([InviteCodeType.STORE_OWNER, InviteCodeType.COURIER]),
    storeId: z.string().uuid().optional(),
    courierId: z.string().uuid().optional(),
    /**
     * Muddat (biznes qoida #10) — ixtiyoriy, lekin berilsa kelajakda
     * bo'lishi kerak. O'tmishdagi sana bilan kod yaratish ma'nosiz
     * (u darhol yaroqsiz bo'ladi) va deyarli har doim xato belgisi.
     */
    expiresAt: z.coerce
      .date()
      .refine((d) => d.getTime() > Date.now(), 'expiresAt kelajakda bo\'lishi kerak')
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === InviteCodeType.STORE_OWNER) {
      if (!data.storeId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['storeId'],
          message: 'type=STORE_OWNER uchun storeId majburiy',
        });
      }
      if (data.courierId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['courierId'],
          message: 'type=STORE_OWNER uchun courierId berilmasligi kerak',
        });
      }
    }

    if (data.type === InviteCodeType.COURIER) {
      if (!data.courierId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['courierId'],
          message: 'type=COURIER uchun courierId majburiy',
        });
      }
      if (data.storeId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['storeId'],
          message: 'type=COURIER uchun storeId berilmasligi kerak',
        });
      }
    }
  });

export type CreateInviteCodeInput = z.infer<typeof createInviteCodeSchema>;

/**
 * Kodni faollashtirish.
 *
 * `transform` — foydalanuvchi kodni kichik harf bilan yoki bo'shliq bilan
 * kiritishi mumkin ("abcd 1234"). Uni normallashtirmasak, to'g'ri kod ham
 * "topilmadi" beradi va bu foydalanuvchi uchun tushunarsiz bo'ladi.
 */
export const redeemInviteCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/[\s-]/g, ''))
    .pipe(
      z.string().regex(INVITE_CODE_PATTERN, 'Kod formati noto\'g\'ri'),
    ),
});

export type RedeemInviteCodeInput = z.infer<typeof redeemInviteCodeSchema>;

export const revokeInviteCodeSchema = z.object({
  reason: z.string().trim().min(1).max(500).optional(),
});

export type RevokeInviteCodeInput = z.infer<typeof revokeInviteCodeSchema>;

/** Ro'yxat filtrlari — generik DSL emas, aniq maydonlar (contract §1.6). */
export const listInviteCodesQuerySchema = paginationQuerySchema.extend({
  type: z.enum([InviteCodeType.STORE_OWNER, InviteCodeType.COURIER]).optional(),
  status: z
    .enum([
      InviteCodeStatus.PENDING,
      InviteCodeStatus.USED,
      InviteCodeStatus.EXPIRED,
      InviteCodeStatus.REVOKED,
    ])
    .optional(),
  storeId: z.string().uuid().optional(),
  courierId: z.string().uuid().optional(),
  /** Faqat ADMIN uchun ta'sirli — SUPER_ADMIN'da o'z mahallasi bilan almashtiriladi. */
  neighborhoodId: z.string().uuid().optional(),
});

export type ListInviteCodesQuery = z.infer<typeof listInviteCodesQuerySchema>;

/** Saralashga ruxsat etilgan maydonlar (indeksga ega bo'lganlari). */
export const INVITE_CODE_SORT_FIELDS = ['createdAt', 'expiresAt', 'usedAt'] as const;
