import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/scripts/bootstrap.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  // Workspace paketlari manba sifatida import qilingani uchun ular
  // bundle ichiga kiradi. Tashqi npm paketlari esa `node_modules`dan
  // yuklanadi — ularni bundle qilish image hajmini keraksiz oshiradi.
  noExternal: [/^@qorgon\//],
  external: [
    '@prisma/client',
    // NATIV modul: platformaga xos `.node` binarlarini `require`
    // orqali tanlaydi. Bundler bu tanlovni statik hal qila olmaydi va
    // MAVJUD BO'LMAGAN platformalar uchun ham fayl qidiradi
    // (argon2.win32-x64-msvc.node va h.k.) — natijada build yiqiladi.
    //
    // Bu yerga tushishining sababi: uni `@qorgon/crypto` import
    // qiladi, u esa `noExternal` bo'yicha bundle ichiga kiradi.
    // Tashqi deb belgilanmasa, esbuild uning bog'liqliklarini ham
    // ergashib bundle qilishga urinadi.
    '@node-rs/argon2',
  ],
  sourcemap: true,
  clean: true,
});
