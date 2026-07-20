import { Prisma, type PrismaClient } from '@prisma/client';
import { RoleName, UserRoleStatus, type AuthContext, type MyProfileDto } from '@qorgon/types';
import type { UpdateMyProfileInput } from '@qorgon/shared';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { IdentityService } from '../auth/identity.service';
import { NeighborhoodService } from '../neighborhoods/neighborhood.service';

export class UserService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly identityService: IdentityService,
    private readonly neighborhoodService: NeighborhoodService,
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

    // Mijozning mahallasi — CUSTOMER rolidagi UserRole'da.
    const customerRole = auth.roles.find((r) => r.role === RoleName.CUSTOMER);
    const neighborhoodId = customerRole?.neighborhoodId ?? null;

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
   * `neighborhoodId` berilsa, u `User` jadvaliga emas, CUSTOMER rolidagi
   * `UserRole.neighborhoodId` ga yoziladi. Sabab: mahalla foydalanuvchining
   * emas, uning ROLIning xususiyati — bir odam bir mahallada mijoz,
   * boshqasida kuryer bo'lishi mumkin.
   */
  async updateMyProfile(
    auth: AuthContext,
    input: UpdateMyProfileInput,
  ): Promise<MyProfileDto> {
    if (input.neighborhoodId) {
      await this.neighborhoodService.assertActive(input.neighborhoodId);
    }

    const customerRole = auth.roles.find((r) => r.role === RoleName.CUSTOMER);

    if (input.neighborhoodId && !customerRole) {
      throw AppError.forbidden(
        ErrorCode.ROLE_NOT_ASSIGNED,
        'Sizda mijoz roli yo\'q',
        `user=${auth.userId} da CUSTOMER UserRole topilmadi`,
      );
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

        if (input.neighborhoodId && customerRole) {
          await tx.userRole.update({
            where: { id: customerRole.userRoleId },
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

        // `@@unique([userId, roleId, neighborhoodId])` — bu userda shu
        // mahallada allaqachon CUSTOMER roli bor (amalda bo'lmasligi kerak,
        // chunki biz mavjud rolni yangilayapmiz).
        throw AppError.conflict('Bu ma\'lumot allaqachon band');
      }
      throw error;
    }

    // Rol o'zgardi (neighborhoodId) → cache tozalanishi SHART, aks holda
    // do'konlar ro'yxati eski mahalla bo'yicha filtrlanadi.
    await this.identityService.invalidate(auth.userId);

    // Yangilangan kontekstni qayta yuklaymiz — javob eng so'nggi
    // holatni qaytarsin.
    const identity = await this.identityService.loadIdentity(auth.userId);
    return this.getMyProfile({ ...auth, roles: identity.roles });
  }

  /**
   * Mijozning faol mahallasi — do'kon ro'yxati va buyurtma uchun.
   *
   * Onboarding tugallanmagan bo'lsa ochiq xato beramiz: client
   * onboarding ekraniga yo'naltirishi kerakligini aniq bilsin.
   */
  requireCustomerNeighborhood(auth: AuthContext): string {
    const customerRole = auth.roles.find((r) => r.role === RoleName.CUSTOMER);

    if (!customerRole) {
      throw AppError.forbidden(
        ErrorCode.ROLE_NOT_ASSIGNED,
        'Sizda mijoz roli yo\'q',
        `user=${auth.userId}`,
      );
    }

    if (!customerRole.neighborhoodId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Avval mahallangizni tanlang',
        `user=${auth.userId} CUSTOMER roli mahallaga bog'lanmagan (onboarding tugallanmagan)`,
      );
    }

    if (customerRole.status !== UserRoleStatus.ACTIVE) {
      throw AppError.forbidden(ErrorCode.ROLE_SUSPENDED, 'Mijoz rolingiz to\'xtatilgan');
    }

    return customerRole.neighborhoodId;
  }
}
