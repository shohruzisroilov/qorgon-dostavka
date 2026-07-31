/**
 * Server xatosi — matndan tashqari HOLAT KODI bilan.
 *
 * Xabar matniga qarab qaror qabul qilish (masalan xabarda "buyurtmalar"
 * so'zi bormi) mo'rt: serverdagi bitta so'z o'zgarsa, admin paneldagi
 * mantiq jimgina buziladi. Shuning uchun `status`/`code` ham saqlanadi —
 * 409 (CONFLICT) ni aniqlash uchun shuning o'zi yetarli.
 *
 * Alohida faylda: `AuthContext.tsx` faqat komponent/hook eksport qilsa,
 * Vite'ning fast refresh'i to'g'ri ishlaydi.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** Xato 409 (CONFLICT) mi — ya'ni `force` bilan qayta urinib ko'rsa bo'ladimi. */
export function isConflictError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 409;
}
