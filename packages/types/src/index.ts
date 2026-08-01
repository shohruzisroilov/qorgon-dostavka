/**
 * Paket barrel'i.
 *
 * `export * from './...'` ATAYLAB ishlatilmadi.
 *
 * Sabab: TypeScript fayllari alohida-alohida transpilyatsiya qilinganda
 * (tsx, esbuild, `isolatedModules`), Node'ning ESM linkeri `export *`
 * zanjiri orqali nomlangan eksportlarni statik aniqlay olmaydi. Natijada
 * `import { TokenType } from '@qorgon/types'` runtime'da
 * "does not provide an export named 'TokenType'" xatosi beradi —
 * typecheck esa buni ko'rmaydi, chunki TS uchun hammasi joyida.
 *
 * Aniq eksport ro'yxati bu muammoni butunlay yopadi va qaysi API
 * ommaviy ekanini ham hujjatlashtiradi.
 */

// ── Qiymatlar (const enum obyektlari va massivlar) ──────────────────
export {
  RoleName,
  UserRoleStatus,
  ROLE_NAMES,
  MINI_APP_ROLES,
  ADMIN_PANEL_ROLES,
  NEIGHBORHOOD_SCOPED_ROLES,
} from './enums';

export { TokenType, DeviceAuthStatus } from './auth';

export { InviteCodeType, InviteCodeStatus } from './invite-code';

export { SortDirection, PAGINATION_DEFAULTS } from './pagination';

export {
  StoreStatus,
  OrderStatus,
  ACTIVE_ORDER_STATUSES,
  TERMINAL_ORDER_STATUSES,
  MAX_CONCURRENT_ORDERS,
} from './customer';

export {
  RealtimeEvent,
  RealtimeControl,
  RealtimeCloseCode,
  BalanceChangeReason,
  NON_RETRYABLE_CLOSE_CODES,
} from './realtime';

// ── Faqat tiplar ────────────────────────────────────────────────────
export type {
  RoleAssignment,
  AuthContext,
  CachedIdentity,
  AccessTokenPayload,
  AuthenticatedUserDto,
  RoleAssignmentDto,
  AuthSessionDto,
  DeviceAuthStartDto,
  DeviceAuthPollDto,
} from './auth';

export type {
  InviteCodeDto,
  CreatedInviteCodeDto,
  RedeemedInviteDto,
} from './invite-code';

export type {
  PaginationMeta,
  PaginatedResult,
  SortRule,
} from './pagination';

export type {
  NeighborhoodDto,
  StoreListItemDto,
  StoreDetailDto,
  MyProfileDto,
  OrderDto,
  OrderDetailDto,
  OrderStatusHistoryDto,
} from './customer';

export type {
  RealtimeEventName,
  RealtimeControlName,
  RealtimeEnvelope,
  RealtimeReadyFrame,
  RealtimeErrorFrame,
  RealtimeCloseCodeValue,
  OrderEventPayload,
  OrderStatusChangedPayload,
  OrderTimerPayload,
  CourierPoolChangedPayload,
  BalanceChangeReasonName,
  BalanceChangedPayload,
} from './realtime';
