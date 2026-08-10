/**
 * Paket barrel'i — aniq eksport ro'yxati.
 * `export *` nima uchun ishlatilmagani: `@qorgon/types/src/index.ts` izohiga qarang.
 */

// ── Permissions ─────────────────────────────────────────────────────
export {
  Permission,
  ROLE_PERMISSIONS,
  getPermissionsForRole,
  roleHasPermission,
} from './permissions/permissions';

// ── Zod schema'lari ─────────────────────────────────────────────────
export {
  telegramLoginSchema,
  deviceAuthPollSchema,
  passwordLoginSchema,
  newPasswordSchema,
  changePasswordSchema,
  refreshTokenSchema,
  logoutSchema,
} from './schemas/auth.schema';

export type {
  TelegramLoginInput,
  DeviceAuthPollInput,
  PasswordLoginInput,
  ChangePasswordInput,
  RefreshTokenInput,
  LogoutInput,
} from './schemas/auth.schema';

// ── Pagination ──────────────────────────────────────────────────────
export {
  paginationQuerySchema,
  dateRangeQuerySchema,
} from './schemas/pagination.schema';

export type { PaginationQuery, DateRangeQuery } from './schemas/pagination.schema';

// ── Invite codes ────────────────────────────────────────────────────
export {
  createInviteCodeSchema,
  redeemInviteCodeSchema,
  revokeInviteCodeSchema,
  listInviteCodesQuerySchema,
  INVITE_CODE_SORT_FIELDS,
  INVITE_CODE_LENGTH,
  INVITE_CODE_PATTERN,
} from './schemas/invite-code.schema';

export type {
  CreateInviteCodeInput,
  RedeemInviteCodeInput,
  RevokeInviteCodeInput,
  ListInviteCodesQuery,
} from './schemas/invite-code.schema';

// ── Customer oqimi (neighborhoods / users / stores / orders) ────────
export {
  phoneNumberSchema,
  firstNameSchema,
  lastNameSchema,
  listNeighborhoodsQuerySchema,
  NEIGHBORHOOD_SORT_FIELDS,
  updateMyProfileSchema,
  listStoresQuerySchema,
  listCouriersQuerySchema,
  listUserRolesQuerySchema,
  listAllUsersQuerySchema,
  STORE_SORT_FIELDS,
  createOrderSchema,
  cancelOrderSchema,
  confirmOrderSchema,
  markReadyOrderSchema,
  updateSubtotalOrderSchema,
  rejectOrderSchema,
  listOrdersQuerySchema,
  ORDER_SORT_FIELDS,
  orderCodeParamSchema,
  assignCourierSchema,
  createOrderReviewSchema,
} from './schemas/customer.schema';

export type {
  ListNeighborhoodsQuery,
  UpdateMyProfileInput,
  ListStoresQuery,
  CreateOrderInput,
  CancelOrderInput,
  ConfirmOrderInput,
  MarkReadyOrderInput,
  UpdateSubtotalOrderInput,
  RejectOrderInput,
  ListOrdersQuery,
  AssignCourierInput,
  CreateOrderReviewInput,
} from './schemas/customer.schema';

// ── Buyurtma qoidalari (server va client uchun bir xil) ─────────────
export { canCustomerCancelOrder, canStoreCancelOrder, hasStoreSetAmount } from './order-rules';

// ── Formatlash (ko'rsatish uchun) ────────────────────────────────────
export {
  CURRENCY_LABEL,
  groupDigits,
  onlyDigits,
  formatMoney,
  formatMoneyWithCurrency,
  formatMoneyInput,
  formatPhone,
  formatPhoneInput,
  normalizePhone,
} from './format';

// ── Hisobot va eksport ──────────────────────────────────────────────
export {
  formatDateTime,
  formatMinutes,
  describePeriod,
  toCsv,
  csvPhoneCell,
  matchesSearch,
} from './report';

export type { ReportPeriod } from './report';

// ── Telefon raqamini tekshirish ─────────────────────────────────────
export {
  UZ_MOBILE_CODES,
  UZ_PHONE_MESSAGE,
  checkUzPhone,
  isValidUzPhone,
  uzPhoneError,
  optionalUzPhoneError,
} from './phone';

export type { UzPhoneProblem } from './phone';

// ── Enum yorliqlari (ekranga chiqadigan nomlar) ─────────────────────
export {
  ORDER_STATUS_LABEL,
  USER_ROLE_STATUS_LABEL,
  ROLE_LABEL,
  ENTITY_STATUS_LABEL,
  INVITE_STATUS_LABEL,
  BALANCE_TX_LABEL,
  humanizeKey,
  orderStatusLabel,
  userRoleStatusLabel,
  roleLabel,
  entityStatusLabel,
  inviteStatusLabel,
  balanceTxLabel,
  cleanNote,
} from './labels';
