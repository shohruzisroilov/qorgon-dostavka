/**
 * Production bootstrap — bir martalik boshlang'ich ma'lumot.
 *
 * Migratsiya bazani QURADI, lekin BO'SH qoldiradi. Tizim ishlashi uchun
 * zarur: rollar, tizim sozlamalari, va birinchi ADMIN. Dev'da buni
 * `prisma/seed.ts` bajaradi, lekin u production runtime image'ida
 * ISHLAMAYDI — tsx (devDependency) va workspace manba kodi u yerda yo'q.
 *
 * Shu skript esa api build'iga bundle qilinadi (tsup `@qorgon/*` ni
 * ichiga oladi), shuning uchun oddiy `node dist/scripts/bootstrap.js`
 * bilan ishlaydi.
 *
 * Idempotent — qayta ishga tushirish xavfsiz (hammasi upsert).
 *
 * Admin FAQAT `BOOTSTRAP_ADMIN_USERNAME` va `BOOTSTRAP_ADMIN_PASSWORD`
 * berilganda yaratiladi/yangilanadi. Berilmasa — faqat rollar va
 * sozlamalar seed qilinadi.
 */
import { RoleName, UserRoleStatus } from '@prisma/client';
import { prisma, DEFAULT_SETTINGS } from '@qorgon/database';
import { PasswordService } from '@qorgon/crypto';

async function seedRoles(): Promise<void> {
  for (const name of Object.values(RoleName)) {
    await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
  }
  console.log(`  ✓ rollar: ${await prisma.role.count()} ta`);
}

async function seedSettings(): Promise<void> {
  for (const setting of DEFAULT_SETTINGS) {
    // GLOBAL standart qatori (`neighborhoodId = null`). Postgres NULL'ni
    // unique cheklovda topa olmagani uchun `upsert` emas, qo'lda qidiruv.
    const existing = await prisma.systemSettings.findFirst({
      where: { key: setting.key, neighborhoodId: null },
      select: { id: true },
    });

    if (existing) {
      // `value` QAYTA YOZILMAYDI — admin qo'lda o'zgartirgan qiymat
      // default'ga qaytib ketmasin. Faqat izoh yangilanadi.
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
  console.log(`  ✓ sozlamalar: ${DEFAULT_SETTINGS.length} ta`);
}

async function createAdmin(): Promise<void> {
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!username || !password) {
    console.log('  → BOOTSTRAP_ADMIN_USERNAME/PASSWORD berilmagan — admin o\'tkazib yuborildi');
    return;
  }

  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: RoleName.ADMIN } });
  const passwordHash = await new PasswordService().hash(password);

  const admin = await prisma.user.upsert({
    where: { username },
    update: { passwordHash, firstName: 'Admin', lastName: '' },
    create: { username, passwordHash, firstName: 'Admin', lastName: '' },
  });

  // ADMIN — global rol (mahallaga bog'lanmaydi). `userId` bo'yicha upsert:
  // har userda aynan bitta rol.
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

  console.log(`  ✓ ADMIN: username=${admin.username}`);
}

async function main(): Promise<void> {
  console.log('\nBootstrap boshlandi\n');
  await seedRoles();
  await seedSettings();
  await createAdmin();
  console.log('\n✓ Bootstrap tugadi\n');
}

main()
  .catch((error) => {
    console.error('\n✗ Bootstrap xatosi:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
