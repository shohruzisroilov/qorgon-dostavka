const API_URL = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000/api/v1';
const API_ORIGIN = new URL(API_URL).origin;

/**
 * Server nisbiy yo'l qaytaradi (`/uploads/stores/<uuid>.jpg`) — u
 * `/api/v1` ostida EMAS, API'ning ILDIZ domenida joylashgan
 * (`app.ts`dagi `@fastify/static`). Shuning uchun `API_URL`dan faqat
 * origin (`https://api.qorgondastavka.uz`) olinib, nisbiy yo'l unga
 * ulanadi.
 */
export function resolveImageUrl(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;
  return `${API_ORIGIN}${imageUrl}`;
}
