import { Prisma, type PrismaClient } from '@prisma/client';
import { RoleName, type AuthContext, type MyProfileDto } from '@qorgon/types';
import type { UpdateMyProfileInput } from '@qorgon/shared';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { IdentityService } from '../auth/identity.service';
import { NeighborhoodService } from '../neighborhoods/neighborhood.service';
import { RoleClaimService } from '../roles/role-claim.service';

export class UserService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly identityService: IdentityService,
    private readonly neighborhoodService: NeighborhoodService,
    private readonly roleClaimService: RoleClaimService,
  ) {}

  /**
   * Joriy foydalanuvchi profili.
   *
   * `isProfileComplete` — Mini App shu bayroq bo'yicha onboarding
   * ko'rsatish/ko'rsatmaslikni hal qiladi. U SERVERDA hisoblanadi,
   * client'da emas: shart o'zgarsa (masalan manzil ham majburiy
   * bo'lsa), faqat backend yangilanadi va barcha client versiyalari
   * darhol to'g'ri ishlaydi.
   */
  async getMyProfile(auth: AuthContext): Promise<MyProfileDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: {
        id: true,
        telegramId: true,
        firstName: true,
        lastName: true,
        telegramUsername: true,
        phoneNumber: true,
        createdAt: true,
      },
    });

    // Mahalla rolning xususiyati: mijozda u onboarding'da tanlanadi,
    // kuryer/do'konchida esa admin belgilaydi. Yagona rol bo'lgach
    // ikkalasi ham bitta joydan o'qiladi.
    const neighborhoodId = auth.activeRole.neighborhoodId;

    const neighborhood = neighborhoodId
      ? await this.prisma.neighborhood.findUnique({
          where: { id: neighborhoodId },
          select: { name: true },
        })
      : null;

    return {
      id: user.id,
      // Saytdan kiradigan adminda Telegram hisobi bo'lmasligi mumkin.
      telegramId: user.telegramId?.toString() ?? null,
      firstName: user.firstName,
      lastName: user.lastName,
      telegramUsername: user.telegramUsername,
      phoneNumber: user.phoneNumber,
      neighborhoodId,
      neighborhoodName: neighborhood?.name ?? null,
      isProfileComplete: user.phoneNumber !== null && neighborhoodId !== null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  /**
   * Profil yangilash — onboarding va keyingi tahrirlar uchun bir xil endpoint.
   *
   * `neighborhoodId` berilsa, u `User` jadvaliga emas, `UserRole` ga
   * yoziladi: mahalla foydalanuvchining emas, uning ROLIning xususiyati.
   *
   * Mahallani FAQAT mijoz o'zgartira oladi. Kuryer va do'konchining
   * mahallasi admin tomonidan belgilanadi — agar ular uni o'zi
   * almashtira olsa, boshqa mahalladagi buyurtmalarga kirish ochilib
   * ketardi (scope izolyatsiyasining buzilishi).
   */
  async updateMyProfile(
    auth: AuthContext,
    input: UpdateMyProfileInput,
  ): Promise<MyProfileDto> {
    if (input.neighborhoodId) {
      await this.neighborhoodService.assertActive(input.neighborhoodId);

      if (auth.activeRole.role !== RoleName.CUSTOMER) {
        throw AppError.forbidden(
          ErrorCode.FORBIDDEN,
          'Mahallangizni faqat administrator o\'zgartira oladi',
          `user=${auth.userId} rol="${auth.activeRole.role}" mahallani o'zgartirmoqchi bo'ldi`,
        );
      }
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const userData: Prisma.UserUpdateInput = {};
        if (input.firstName !== undefined) userData.firstName = input.firstName;
        if (input.lastName !== undefined) userData.lastName = input.lastName;
        if (input.phoneNumber !== undefined) userData.phoneNumber = input.phoneNumber;

        if (Object.keys(userData).length > 0) {
          await tx.user.update({ where: { id: auth.userId }, data: userData });
        }

        if (input.neighborhoodId) {
          await tx.userRole.update({
            where: { id: auth.activeRole.userRoleId },
            data: { neighborhoodId: input.neighborhoodId },
          });
        }
      });
    } catch (error) {
      // Telefon raqami `@unique` — boshqa akkaunt allaqachon band qilgan.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = (error.meta?.target as string[] | undefined)?.join(',') ?? '';

        if (target.includes('phoneNumber')) {
          throw new AppError({
            statusCode: 409,
            code: ErrorCode.CONFLICT,
            message: 'Bu telefon raqami boshqa hisobga biriktirilgan',
            internalDetail: `user=${auth.userId} band raqamni yozmoqchi bo'ldi`,
          });
        }

        throw AppError.conflict('Bu ma\'lumot allaqachon band');
      }
      throw error;
    }

    // Rol o'zgardi (neighborhoodId) → cache tozalanishi SHART, aks holda
    // do'konlar ro'yxati eski mahalla bo'yicha filtrlanadi.
    await this.identityService.invalidate(auth.userId);

    // Telefon saqlangach: shu raqamga SUPER_ADMIN oldindan kuryer yoki
    // do'kon biriktirib qo'ygan bo'lsa, mijoz roli o'shanga ALMASHADI.
    // Servis o'zi cache'ni tozalaydi, shuning uchun quyidagi qayta
    // yuklash allaqachon yangi rolni ko'radi.
    if (input.phoneNumber !== undefined) {
      await this.roleClaimService.claimByPhone(auth.userId, input.phoneNumber);
    }

    // Yangilangan kontekstni qayta yuklaymiz — javob eng so'nggi
    // holatni qaytarsin.
    const identity = await this.identityService.loadIdentity(auth.userId);

    // Rol almashgan bo'lishi mumkin, shuning uchun `activeRole` ham
    // yangilanadi — aks holda javobda eski mahalla qaytardi.
    return this.getMyProfile({
      ...auth,
      activeRole: identity.role ?? auth.activeRole,
    });
  }

  /**
   * Mijozning faol mahallasi — do'kon ro'yxati va buyurtma uchun.
   *
   * Onboarding tugallanmagan bo'lsa ochiq xato beramiz: client
   * onboarding ekraniga yo'naltirishi kerakligini aniq bilsin.
   */
  requireCustomerNeighborhood(auth: AuthContext): string {
    // `auth.activeRole` ga tushish uchun rol allaqachon ACTIVE bo'lishi
    // shart (`IdentityService` SUSPENDED rolni umuman yuklamaydi),
    // shuning uchun bu yerda status qayta tekshirilmaydi.
    if (auth.activeRole.role !== RoleName.CUSTOMER) {
      throw AppError.forbidden(
        ErrorCode.ROLE_NOT_ASSIGNED,
        'Bu amal faqat mijozlar uchun',
        `user=${auth.userId} roli "${auth.activeRole.role}"`,
      );
    }

    if (!auth.activeRole.neighborhoodId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Avval mahallangizni tanlang',
        `user=${auth.userId} CUSTOMER roli mahallaga bog'lanmagan (onboarding tugallanmagan)`,
      );
    }

    return auth.activeRole.neighborhoodId;
  }

  /**
   * Mobile ilovadagi Expo Push tokenni saqlaydi.
   *
   * ══════════════════════════════════════════════════════════════════════
   *  TOKEN QURILMANIKI, ODAMNIKI EMAS.
   *
   *  Expo tokeni telefonni belgilaydi. Bitta telefonda avval do'konchi,
   *  keyin kuryer kirsa, token ikkala foydalanuvchi qatorida ham qolib
   *  ketardi — natijada mijoz buyurtma berganda do'konchiga atalgan
   *  "YANGI BUYURTMA KELDI!" xabari kuryerning telefonida chiqib,
   *  ovoz chalardi.
   *
   *  Shuning uchun tokenni yozishdan OLDIN uni boshqa hammadan uzamiz:
   *  bitta token — bitta egasi.
   * ══════════════════════════════════════════════════════════════════════
   */
  async updateExpoPushToken(userId: string, token: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.user.updateMany({
        where: { expoPushToken: token, NOT: { id: userId } },
        data: { expoPushToken: null },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: { expoPushToken: token },
      }),
    ]);
  }

  /** Foydalanuvchining hozirgi qurilma tokeni (bo'lmasa `null`). */
  async getExpoPushToken(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { expoPushToken: true },
    });

    return user?.expoPushToken ?? null;
  }

  /**
   * Qurilma tokenini uzadi — ilovadan chiqishda.
   *
   * `userId` bo'yicha emas, TOKEN bo'yicha tozalanadi: bir odamning
   * ikkita telefoni bo'lsa, birida chiqish ikkinchisini jim qoldirmasligi
   * kerak.
   */
  async clearExpoPushToken(token: string): Promise<void> {
    await this.prisma.user.updateMany({
      where: { expoPushToken: token },
      data: { expoPushToken: null },
    });
  }
}
