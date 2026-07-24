/**
 * Ilova marshrutlari — yagona manba.
 *
 * Yo'llar string sifatida har joyda qo'lda yozilsa, birini o'zgartirib
 * ikkinchisini unutish oson: `<Link to="/ordres/1">` kabi xato faqat
 * ishga tushirganda ko'rinadi. Bu yerda ular bitta joyda va
 * typecheck ular ustidan turadi.
 */
export const Routes = {
  home: '/',
  orderDetails: (orderId: string) => `/orders/${orderId}`,
  history: '/history',
  balance: '/balance',
  earnings: '/earnings',
  profile: '/profile',
  editProfile: '/profile/edit',
  invite: '/invite',

  /** Admin panel — alohida bo'lim, o'z ichki marshrutlari bilan. */
  admin: '/admin',
} as const;

/** Pastki navigatsiya ko'rinadigan ekranlar. */
export const TAB_ROUTES: readonly string[] = [
  Routes.home,
  Routes.history,
  Routes.profile,
  Routes.balance,
  Routes.earnings,
];
