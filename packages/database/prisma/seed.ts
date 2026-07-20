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
  const bootstrapTelegramId = process.env.BOOTSTRAP_ADMIN_TELEGRAM_ID;

  if (!bootstrapTelegramId) {
    console.log('→ Dev ma\'lumotlari o\'tkazib yuborildi (BOOTSTRAP_ADMIN_TELEGRAM_ID yo\'q)');
    return;
  }

  console.log('→ Dev ma\'lumotlari...');

  const neighborhood = await prisma.neighborhood.upsert({
    where: { name_region: { name: 'Test Mahalla', region: 'Toshkent' } },
    update: {},
    create: {
      name: 'Test Mahalla',
      region: 'Toshkent',
      centerLat: 41.311081,
      centerLng: 69.240562,
      radiusMeters: 3000,
      isActive: true,
    },
  });
  console.log(`  ✓ Mahalla: ${neighborhood.name} (${neighborhood.id})`);

  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { name: RoleName.ADMIN },
  });

  // Bootstrap admin HAM Telegram, HAM sayt orqali kira oladi.
  //
  // Sayt logini bo'lmasa, `admin.<domen>` ga birinchi kirishning iloji
  // yo'q edi: super adminni admin yaratadi, adminni esa faqat shu seed.
  //
  // Parol dev uchun oldindan ma'lum. Production'da bu qiymatlar
  // muhitdan keladi va seed umuman ishga tushirilmaydi.
  const bootstrapUsername = process.env.BOOTSTRAP_ADMIN_USERNAME ?? 'admin';
  const bootstrapPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? 'admin_dev_parol_12345';
  const passwordHash = await hashPassword(bootstrapPassword);

  const admin = await prisma.user.upsert({
    where: { telegramId: BigInt(bootstrapTelegramId) },
    // Parol har seed'da yangilanadi — dev'da uni unutib qolish
    // muammosi bo'lmasin.
    update: { username: bootstrapUsername, passwordHash },
    create: {
      telegramId: BigInt(bootstrapTelegramId),
      username: bootstrapUsername,
      passwordHash,
      firstName: 'Bootstrap',
      lastName: 'Admin',
    },
  });

  // ADMIN — global rol, mahallaga bog'lanmaydi (neighborhoodId: null).
  const existingAdminRole = await prisma.userRole.findFirst({
    where: { userId: admin.id, roleId: adminRole.id },
  });

  const adminUserRole =
    existingAdminRole ??
    (await prisma.userRole.create({
      data: {
        userId: admin.id,
        roleId: adminRole.id,
        neighborhoodId: null,
        status: UserRoleStatus.ACTIVE,
      },
    }));

  // Bootstrap admin CUSTOMER rolini ham oladi — Mini App'ni ham sinab
  // ko'ra olishi uchun (rol almashtirish oqimini test qilish).
  const customerRole = await prisma.role.findUniqueOrThrow({
    where: { name: RoleName.CUSTOMER },
  });

  const existingCustomerRole = await prisma.userRole.findFirst({
    where: { userId: admin.id, roleId: customerRole.id },
  });

  if (!existingCustomerRole) {
    await prisma.userRole.create({
      data: {
        userId: admin.id,
        roleId: customerRole.id,
        neighborhoodId: null,
        status: UserRoleStatus.ACTIVE,
      },
    });
  }

  if (!admin.activeUserRoleId) {
    await prisma.user.update({
      where: { id: admin.id },
      data: { activeUserRoleId: adminUserRole.id },
    });
  }

  console.log(`  ✓ ADMIN: telegramId=${bootstrapTelegramId} (${admin.id})`);

  // ── Ikkinchi mahalla — qamrov izolyatsiyasini sinash uchun ────────
  const otherNeighborhood = await prisma.neighborhood.upsert({
    where: { name_region: { name: 'Boshqa Mahalla', region: 'Toshkent' } },
    update: {},
    create: {
      name: 'Boshqa Mahalla',
      region: 'Toshkent',
      centerLat: 41.35,
      centerLng: 69.28,
      radiusMeters: 3000,
    },
  });
  console.log(`  ✓ Mahalla: ${otherNeighborhood.name} (${otherNeighborhood.id})`);

  // ── SUPER_ADMIN'lar (har mahallaga bittadan) ─────────────────────
  const superAdminRole = await prisma.role.findUniqueOrThrow({
    where: { name: RoleName.SUPER_ADMIN },
  });

  async function ensureSuperAdmin(telegramId: bigint, name: string, nbId: string) {
    const user = await prisma.user.upsert({
      where: { telegramId },
      update: {},
      create: { telegramId, firstName: name },
    });

    const existing = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: superAdminRole.id, neighborhoodId: nbId },
    });

    const userRole =
      existing ??
      (await prisma.userRole.create({
        data: {
          userId: user.id,
          roleId: superAdminRole.id,
          neighborhoodId: nbId,
          status: UserRoleStatus.ACTIVE,
        },
      }));

    if (!user.activeUserRoleId) {
      await prisma.user.update({
        where: { id: user.id },
        data: { activeUserRoleId: userRole.id },
      });
    }

    return user;
  }

  await ensureSuperAdmin(BigInt('900000001'), 'SuperAdmin Test', neighborhood.id);
  await ensureSuperAdmin(BigInt('900000002'), 'SuperAdmin Boshqa', otherNeighborhood.id);
  console.log('  ✓ 2 ta SUPER_ADMIN (har mahallaga bittadan)');

  // ── Do'kon va kuryer — invite code maqsadi sifatida ──────────────
  // Odatda bularni SUPER_ADMIN API orqali yaratadi (Stores/Couriers
  // modullari). Ular hali yozilmagani uchun seed'da yaratamiz.
  const existingStore = await prisma.store.findFirst({
    where: { name: 'Test Do\'kon', neighborhoodId: neighborhood.id },
  });

  const store =
    existingStore ??
    (await prisma.store.create({
      data: {
        name: 'Test Do\'kon',
        category: 'Oziq-ovqat',
        phoneNumber: '+998901112233',
        address: 'Navoiy ko\'chasi 1',
        neighborhoodId: neighborhood.id,
        createdByAdminId: admin.id,
        // DIQQAT: production oqimida do'kon INACTIVE yaratiladi va
        // egasi invite code orqali ulangach SUPER_ADMIN uni faollashtiradi
        // (`PATCH /stores/:id/status` — Stores admin moduli).
        // Bu yerda ACTIVE — chunki u dev/test fixture'i va mijoz oqimini
        // sinash uchun do'kon darhol ko'rinishi kerak.
        status: StoreStatus.ACTIVE,
        // Balans do'kon bilan BIRGA yaratiladi — busiz komissiya
        // yechishda "balans topilmadi" xatosi chiqardi.
        balance: { create: { amount: 0 } },
      },
    }));
  console.log(`  ✓ Do'kon: ${store.name} (${store.id})`);

  const existingCourier = await prisma.courier.findFirst({
    where: { fullName: 'Test Kuryer', neighborhoodId: neighborhood.id },
  });

  const courier =
    existingCourier ??
    (await prisma.courier.create({
      data: {
        fullName: 'Test Kuryer',
        vehicleType: 'velosiped',
        phoneNumber: '+998904445566',
        neighborhoodId: neighborhood.id,
        createdByAdminId: admin.id,
        // Dev fixture — production'da SUPER_ADMIN faollashtiradi.
        status: CourierStatus.ACTIVE,
        balance: { create: { amount: 0 } },
      },
    }));
  console.log(`  ✓ Kuryer: ${courier.fullName} (${courier.id})`);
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
