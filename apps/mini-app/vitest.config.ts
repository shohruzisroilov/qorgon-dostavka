import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Komponent testlari uchun jsdom.
 *
 * Nega kerak: forma mantiqi endi `react-hook-form` da va u DOM bilan
 * ishlaydi (`ref` orqali qiymat o'qiydi). Bunday integratsiyani
 * faqat haqiqiy DOM'da tekshirish mumkin — tip tekshiruvi uni
 * ko'rmaydi.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['test/**/*.test.tsx'],
  },
});
