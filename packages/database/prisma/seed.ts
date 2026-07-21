import { PrismaClient, RoleName, UserRoleStatus, StoreStatus, CourierStatus } from '@prisma/client';
import { PasswordService } from '@qorgon/crypto';
import { DEFAULT_SETTINGS } from '../src/settings-keys';

const prisma = new PrismaClient();

/**
 * Parol xeshi API bilan AYNAN bir xil algoritmda yasaladi — ikkalasi
 * ham `@qorgon/crypto` dagi bitta implementatsiyani ishlatadi. Nusxa
 * ko'chirilganda formatlar vaqt o'tib ajralib ketardi va seed yaratgan
 * parol bilan saytga kirib bo'lmasdi.
 */
const hashPassword = (plain: string) => new PasswordService().hash(plain);

/**
 * Seed — tizim ishlashi uchun ZARUR bo'lgan boshlang'ich ma'lumotlar.
 *
 * Ikki turga bo'lingan:
 *   - MAJBURIY (har muhitda, production ham): Role jadvali, SystemSettings.
 *     Busiz `findOrCreateUser` ishlamaydi va komissiya hisoblanmaydi.
 *   - DEV (faqat development): test mahalla va bootstrap ADMIN.
 *
 * IDEMPOTENT: `upsert` ishlatilgani uchun bir necha marta ishga tushirish
 * xavfsiz. Bu muhim, chunki seed CI/CD deploy oqimining bir qismi bo'ladi
 * va har deploy'da qayta ishga tushadi.
 */

async function seedRoles(): Promise<void> {
  console.log('→ Rollar...');

  // Object.values(RoleName) — Prisma generatsiya qilgan enum. Yangi rol
  // qo'shilsa, seed'ni tahrirlash SHART emas, u avtomatik yaratiladi.
  for (const name of Object.values(RoleName)) {
    await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  const count = await prisma.role.count();
  console.log(`  ✓ ${count} ta rol tayyor`);
}

async function seedSettings(): Promise<void> {
  console.log('→ Tizim sozlamalari...');

  for (const setting of DEFAULT_SETTINGS) {
    // GLOBAL standart qatori: `neighborhoodId = null`.
    //
    // `upsert` ishlatilmaydi, chunki kalit endi `(key, neighborhoodId)`
    // bo'yicha unique va Postgres NULL'ni unique cheklovda topa olmaydi
    // — Prisma bunday `where` ni qabul qilmaydi. Shu sababli qidiruv
    // qo'lda qilinadi. (Ikkita global qator paydo bo'lishini
    // migratsiyadagi qisman indeks to'sadi.)
    const existing = await prisma.systemSettings.findFirst({
      where: { key: setting.key, neighborhoodId: null },
      select: { id: true },
    });

    if (existing) {
      // MUHIM: `value` QAYTA YOZILMAYDI — faqat izoh yangilanadi.
      // Aks holda har deploy'da admin qo'lda o'zgartirgan komissiya
      // default qiymatga qaytib ketardi.
      await prisma.systemSettings.update({
        where: { id: existing.id },
        data: { description: setting.description },
      });
    } else {
      await prisma.systemSettings.create({
        data: {
          key: setting.key,
          value: setting.value,
          description: setting.description,
          neighborhoodId: null,
        },
      });
    }
  }

  console.log(`  ✓ ${DEFAULT_SETTINGS.length} ta sozlama tayyor`);
}

/**
 * Dev muhiti uchun bootstrap ma'lumotlari.
 *
 * BOOTSTRAP MUAMMOSI: do'kon/kuryerni SUPER_ADMIN yaratadi, SUPER_ADMIN'ni
 * esa ADMIN tayinlaydi. Lekin birinchi ADMIN'ni kim yaratadi? Uni seed
 * yaratadi — bu tizimga kirishning yagona "orqa eshigi", shuning uchun u
 * FAQAT development'da ishlaydi.
 *
 * Production'da birinchi ADMIN qo'lda SQL bilan yoki alohida bir martalik
 * CLI buyrug'i orqali yaratiladi.
 */
async function seedDevelopmentData(): Promise<void> {
  const bootstrapUsername = process.env.BOOTSTRAP_ADMIN_USERNAME ?? 'admin';
  const bootstrapPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? 'admin_dev_parol_12345';
  const bootstrapTelegramId = process.env.BOOTSTRAP_ADMIN_TELEGRAM_ID;

  console.log('→ Dev ma\'lumotlari (Faqat Bosh Admin)...');

  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { name: RoleName.ADMIN },
  });

  const passwordHash = await hashPassword(bootstrapPassword);

  const admin = await prisma.user.upsert({
    where: { username: bootstrapUsername },
    // Parol har seed'da yangilanadi — dev'da uni unutib qolish
    // muammosi bo'lmasin.
    update: { 
      passwordHash, 
      telegramId: bootstrapTelegramId ? BigInt(bootstrapTelegramId) : null,
      firstName: 'Admin',
      lastName: '',
    },
    create: {
      username: bootstrapUsername,
      passwordHash,
      telegramId: bootstrapTelegramId ? BigInt(bootstrapTelegramId) : null,
      firstName: 'Admin',
      lastName: '',
    },
  });

  // ADMIN — global rol, mahallaga bog'lanmaydi (neighborhoodId: null).
  //
  // `upsert` `userId` bo'yicha: har bir userda aynan bitta rol bo'ladi,
  // shuning uchun takroriy seed yangi qator qo'shmaydi, mavjudini
  // ADMIN'ga keltiradi.
  //
  // Bootstrap admin ILGARI CUSTOMER rolini ham olardi — Mini App'ni
  // sinab ko'rish uchun. Endi bu mumkin emas: bitta userda bitta rol.
  // Mijoz oqimini sinash uchun alohida Telegram hisobi kerak.
  await prisma.userRole.upsert({
    where: { userId: admin.id },
    update: {
      roleId: adminRole.id,
      neighborhoodId: null,
      storeId: null,
      courierId: null,
      status: UserRoleStatus.ACTIVE,
    },
    create: {
      userId: admin.id,
      roleId: adminRole.id,
      neighborhoodId: null,
      status: UserRoleStatus.ACTIVE,
    },
  });

  console.log(`  ✓ ADMIN: username=${admin.username} (${admin.id})`);
}

async function main(): Promise<void> {
  const env = process.env.NODE_ENV ?? 'development';
  console.log(`\nSeed boshlandi (NODE_ENV=${env})\n`);

  // Majburiy — har muhitda.
  await seedRoles();
  await seedSettings();

  // Dev — faqat production'dan tashqarida.
  if (env !== 'production') {
    await seedDevelopmentData();
  } else {
    console.log('→ Dev ma\'lumotlari production\'da o\'tkazib yuboriladi');
  }

  console.log('\n✓ Seed tugadi\n');
}

main()
  .catch((error) => {
    console.error('\n✗ Seed xatosi:', error);
    // Nolga teng bo'lmagan exit code — CI/CD deploy'ni to'xtatadi.
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
