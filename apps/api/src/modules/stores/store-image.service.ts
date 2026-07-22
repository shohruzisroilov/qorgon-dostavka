import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB — admin panelda ham shu chegara ko'rsatiladi.

const ALLOWED_MIME_TO_EXT: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Do'kon rasmini diskka saqlaydi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega alohida servis (route ichida emas)
 *
 *  Validatsiya (hajm, tur) va fayl nomi tanlash — HTTP'dan mustaqil
 *  mantiq. Buni shu yerda ushlab, route'ni yupqa qilib qo'yish
 *  testni osonlashtiradi: bu yerga oddiy `Buffer` beriladi, haqiqiy
 *  multipart so'rov qurish shart emas.
 *
 *  Fayl nomi hech qachon klient bergan nomdan OLINMAYDI — `randomUUID()`
 *  bilan yaratiladi. Aks holda `../../etc/passwd` kabi yo'l-obxod
 *  hujumi yoki boshqa do'kon rasmini ustidan yozib yuborish xavfi bor.
 * ══════════════════════════════════════════════════════════════════════
 */
export class StoreImageService {
  private readonly storesDir: string;

  constructor(private readonly uploadsDir: string) {
    this.storesDir = path.join(uploadsDir, 'stores');
  }

  /**
   * Yangi rasmni saqlaydi va ESKISINI o'chiradi (agar bo'lsa).
   * Qaytaradi: DB'ga yoziladigan NISBIY yo'l (masalan `/uploads/stores/<uuid>.jpg`).
   */
  async save(params: {
    buffer: Buffer;
    mimetype: string;
    previousImageUrl?: string | null;
  }): Promise<string> {
    const ext = ALLOWED_MIME_TO_EXT[params.mimetype];
    if (!ext) {
      throw new AppError({
        statusCode: 400,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Rasm formati qo\'llab-quvvatlanmaydi. JPEG, PNG yoki WEBP yuklang.',
        internalDetail: `mimetype=${params.mimetype}`,
      });
    }

    if (params.buffer.length > MAX_IMAGE_BYTES) {
      throw new AppError({
        statusCode: 400,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Rasm hajmi 1 MB dan oshmasligi kerak.',
        internalDetail: `size=${params.buffer.length}`,
      });
    }

    if (params.buffer.length === 0) {
      throw new AppError({
        statusCode: 400,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Rasm fayli bo\'sh.',
      });
    }

    await mkdir(this.storesDir, { recursive: true });

    const filename = `${randomUUID()}.${ext}`;
    await writeFile(path.join(this.storesDir, filename), params.buffer);

    if (params.previousImageUrl) {
      await this.removeIfLocal(params.previousImageUrl);
    }

    return `/uploads/stores/${filename}`;
  }

  async remove(imageUrl: string | null | undefined): Promise<void> {
    if (!imageUrl) return;
    await this.removeIfLocal(imageUrl);
  }

  /** Eski faylni o'chiradi — muvaffaqiyatsiz bo'lsa ham xato tashlamaydi (diskda yetim fayl qolishi jiddiy emas). */
  private async removeIfLocal(imageUrl: string): Promise<void> {
    if (!imageUrl.startsWith('/uploads/stores/')) return;

    const filename = imageUrl.slice('/uploads/stores/'.length);
    // `../` bo'lishi mumkin emas — baribir ikki marta tekshiramiz.
    if (!filename || filename.includes('/') || filename.includes('..')) return;

    try {
      await unlink(path.join(this.storesDir, filename));
    } catch {
      // Fayl allaqachon yo'q yoki disk xatosi — bloklovchi emas.
    }
  }
}
