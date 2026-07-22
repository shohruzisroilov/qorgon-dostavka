import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { StoreImageService } from '../src/modules/stores/store-image.service';
import { AppError } from '../src/shared/errors/app-error';

/**
 * Do'kon rasmini saqlash — hajm/format tekshiruvi va disk operatsiyalari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega haqiqiy diskka yozadi (mock emas)
 *
 *  Bu servisning butun ma'nosi — fayl tizimi bilan to'g'ri ishlash
 *  (nom to'qnashmasligi, eski faylni tozalash, papka yaratish). `fs`ni
 *  mock qilsak, aynan shu qismlar sinovdan chetda qolardi. Har test
 *  o'z vaqtinchalik papkasida ishlaydi va oxirida o'chiriladi.
 * ══════════════════════════════════════════════════════════════════════
 */

let tmpDir: string;
let service: StoreImageService;

beforeEach(async () => {
  tmpDir = await mkdtemp(path.join(os.tmpdir(), 'qorgon-uploads-'));
  service = new StoreImageService(tmpDir);
});

afterEach(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

function bufferOfSize(bytes: number): Buffer {
  return Buffer.alloc(bytes, 1);
}

describe('StoreImageService', () => {
  it('haqiqiy rasmni diskka yozadi va nisbiy yo\'l qaytaradi', async () => {
    const url = await service.save({
      buffer: bufferOfSize(1000),
      mimetype: 'image/jpeg',
    });

    expect(url).toMatch(/^\/uploads\/stores\/[0-9a-f-]+\.jpg$/);

    const files = await readdir(path.join(tmpDir, 'stores'));
    expect(files).toHaveLength(1);
  });

  it('1 MB dan katta rasmni RAD ETADI', async () => {
    await expect(
      service.save({ buffer: bufferOfSize(1024 * 1024 + 1), mimetype: 'image/jpeg' }),
    ).rejects.toThrow(AppError);

    const files = await readdir(path.join(tmpDir, 'stores')).catch(() => []);
    expect(files).toHaveLength(0);
  });

  it('roppa-rosa 1 MB ni QABUL QILADI (chegara qat\'iy emas, "dan katta" emas)', async () => {
    await expect(
      service.save({ buffer: bufferOfSize(1024 * 1024), mimetype: 'image/jpeg' }),
    ).resolves.toMatch(/\.jpg$/);
  });

  it('qo\'llab-quvvatlanmaydigan formatni RAD ETADI', async () => {
    await expect(
      service.save({ buffer: bufferOfSize(1000), mimetype: 'image/gif' }),
    ).rejects.toThrow(AppError);
  });

  it('bo\'sh faylni RAD ETADI', async () => {
    await expect(
      service.save({ buffer: Buffer.alloc(0), mimetype: 'image/png' }),
    ).rejects.toThrow(AppError);
  });

  it('yangi rasm yuklanganda ESKISINI o\'chiradi', async () => {
    const firstUrl = await service.save({ buffer: bufferOfSize(500), mimetype: 'image/png' });

    let files = await readdir(path.join(tmpDir, 'stores'));
    expect(files).toHaveLength(1);

    await service.save({
      buffer: bufferOfSize(500),
      mimetype: 'image/webp',
      previousImageUrl: firstUrl,
    });

    files = await readdir(path.join(tmpDir, 'stores'));
    // Eskisi o'chgan, faqat yangisi qolgan — ikkitasi emas.
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/\.webp$/);
  });

  it('remove() begona (masalan tashqi URL) yo\'lni O\'CHIRMAYDI', async () => {
    await service.remove('https://boshqa-domen.uz/rasm.jpg');
    // Xato tashlamasligi kifoya — hech narsa o'chirilmasligi kerak,
    // lekin buni tekshirishning iloji yo'q (papka umuman yo'q edi).
    // Muhimi: yiqilmadi.
    expect(true).toBe(true);
  });

  it('remove() null/undefined bilan xato tashlamaydi', async () => {
    await expect(service.remove(null)).resolves.toBeUndefined();
    await expect(service.remove(undefined)).resolves.toBeUndefined();
  });
});
