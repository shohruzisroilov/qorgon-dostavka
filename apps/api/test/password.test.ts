import { describe, it, expect } from 'vitest';
import { PasswordService } from '@qorgon/crypto';

/**
 * Parol xeshlash.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Xesh formati IKKI joyda ishlatiladi — API va seed skripti. Format
 *  o'zgarsa (masalan parametrlar tartibi), seed yaratgan parol bilan
 *  saytga kirib bo'lmay qoladi va sabab umuman ko'rinmaydi: xato
 *  "login yoki parol noto'g'ri" bo'ladi, xolos.
 *
 *  `verify` ning buzuq kiritmaga chidamliligi ham muhim: u kirish
 *  yo'lida ishlaydi va istisno tashlasa, 500 qaytarardi — bu esa
 *  hujumchiga "bu hisob mavjud, lekin yozuvi buzuq" degan signal.
 * ══════════════════════════════════════════════════════════════════════
 */
describe('PasswordService', () => {
  const service = new PasswordService();

  it('xeshlagan parolini qayta tekshira oladi', async () => {
    const hash = await service.hash('juda_maxfiy_parol_123');
    await expect(service.verify('juda_maxfiy_parol_123', hash)).resolves.toBe(true);
  });

  it('noto\'g\'ri parolni rad etadi', async () => {
    const hash = await service.hash('juda_maxfiy_parol_123');
    await expect(service.verify('boshqa_parol_123', hash)).resolves.toBe(false);
  });

  it('bir xil parol HAR SAFAR boshqa xesh beradi', async () => {
    // Tasodifiy tuz bo'lmasa, bir xil parolli ikki hisob bazada bir xil
    // qator bo'lardi va bittasini buzgan hujumchi ikkalasini ham ochardi.
    const a = await service.hash('bir_xil_parol_123');
    const b = await service.hash('bir_xil_parol_123');

    expect(a).not.toBe(b);
    await expect(service.verify('bir_xil_parol_123', a)).resolves.toBe(true);
    await expect(service.verify('bir_xil_parol_123', b)).resolves.toBe(true);
  });

  it('argon2id ishlatadi va parametrlarni xesh ICHIDA saqlaydi', async () => {
    // PHC formati: $argon2id$v=19$m=...,t=...,p=...$<tuz>$<xesh>
    //
    // Parametrlar xesh ichida bo'lgani MUHIM: kelajakda ularni
    // oshirsak, eski parollar o'z parametri bilan tekshirilaveradi.
    const hash = await service.hash('parol_12345678');

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$/);
  });

  it('buzuq xeshda istisno TASHLAMAYDI, `false` qaytaradi', async () => {
    const buzuq = [
      '',
      'umuman-xesh-emas',
      '$argon2id$v=19$buzuq', // qismlari yetishmaydi
      '$scrypt$65536$8$1$c2FsdA==$aGFzaA==', // eski format
      '$bcrypt$v=19$m=19456,t=2,p=1$c2FsdA==$aGFzaA==', // boshqa algoritm
    ];

    for (const h of buzuq) {
      await expect(service.verify('parol', h)).resolves.toBe(false);
    }
  });

  it('bo\'sh joyli parolni o\'zgartirmasdan qabul qiladi', async () => {
    // Parol trim QILINMAYDI — bo'sh joy uning bir qismi.
    const hash = await service.hash('  parol bilan joy  ');
    await expect(service.verify('  parol bilan joy  ', hash)).resolves.toBe(true);
    await expect(service.verify('parol bilan joy', hash)).resolves.toBe(false);
  });
});
