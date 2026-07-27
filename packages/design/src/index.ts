/**
 * Qo'rg'on Dostavka dizayn tizimi.
 *
 * Mini-app va admin panel SHU paketdan foydalanadi — token va komponent
 * ikki joyda alohida yashasa, ular muqarrar ravishda bir-biridan
 * uzoqlashadi.
 *
 * CSS alohida import qilinadi (ilovaning kirish nuqtasida):
 *   import '@qorgon/design/tokens.css';
 */

export {
  Button,
  Card,
  Badge,
  Field,
  Sheet,
  SegmentedControl,
  Screen,
  Section,
  Row,
} from './primitives';

export type { ButtonProps, CardProps, BadgeTone, SheetProps } from './primitives';

export {
  Skeleton,
  OrderCardSkeleton,
  ListSkeleton,
  LoadingAnnouncer,
  Spinner,
  LoadingState,
  EmptyState,
  ErrorState,
  InlineError,
} from './states';

export type { EmptyStateProps, ErrorStateProps } from './states';

export {
  StatusBadge,
  statusLabel,
  RelayStrip,
  Countdown,
  Money,
  OrderCode,
  useRemainingSeconds,
  formatClock,
} from './order';

export type { RelayStripProps } from './order';

/**
 * Palitra — CSS o'zgaruvchisini o'qiy olmaydigan iste'molchilar uchun
 * (masalan antd `ConfigProvider` temasi). Odatiy holda `var(--brand)`
 * ishlating; buni faqat CSS yetib bormaydigan joyda oling.
 */
export { palette, fonts, radius } from './palette';
