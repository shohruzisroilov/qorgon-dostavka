import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

  build: {
    rollupOptions: {
      output: {
        /**
         * Ant Design alohida bo'lakda.
         *
         * ══════════════════════════════════════════════════════════════
         *  Nega ajratilgan
         *
         *  AntD bundle'ning katta qismini egallaydi (~360 kB gzip) va u
         *  deyarli o'zgarmaydi. Ilova kodi bilan bitta faylda bo'lsa,
         *  har kichik tuzatishdan keyin fayl nomi (hash) o'zgaradi va
         *  admin butun 360 kB ni QAYTADAN yuklab olardi.
         *
         *  Alohida bo'lganda esa u brauzer keshida qoladi: yangilanish
         *  faqat kichik ilova bo'lagini almashtiradi.
         * ══════════════════════════════════════════════════════════════
         */
        manualChunks: (id: string) => {
          if (!id.includes('node_modules')) return undefined;

          // AntD o'z ekotizimi bilan keladi (`rc-*` komponentlari,
          // `@ant-design/*` yordamchilari) — ular birga bo'lishi kerak,
          // aks holda bo'laklar bir-birini aylanma import qiladi.
          if (id.includes('antd') || id.includes('rc-') || id.includes('@ant-design')) {
            return 'antd';
          }
          if (id.includes('react-dom') || id.includes('/react/')) return 'react';
          if (id.includes('@tanstack')) return 'query';

          return 'vendor';
        },
      },
    },

    // AntD bo'lagi ataylab katta — ogohlantirish chegarasi shunga
    // moslandi, aks holda u har build'da behuda chiqib turardi.
    chunkSizeWarningLimit: 1200,
  },
});
