import { OrderStatus, RoleName } from '@qorgon/types';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

/**
 * Buyurtma holat mashinasi — BARCHA status o'tishlari shu yerda.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega markazlashgan:
 *
 *  O'tishlar tarqoq `if` operatorlarida yashasa, vaqt o'tib ular
 *  bir-biriga zid bo'lib qoladi va `DELIVERED` → `PENDING` kabi
 *  imkonsiz o'tishlar paydo bo'ladi. Bitta jadval esa har qanday
 *  yangi o'tishni ongli qaror qilishga majbur qiladi va uni
 *  test qilish oson.
 * ══════════════════════════════════════════════════════════════════════
 */

/** Har bir statusdan qaysi statusga o'tish mumkin. */
const ALLOWED_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  [OrderStatus.NEW]: [OrderStatus.WAITING_FOR_STORE, OrderStatus.CANCELLED],
  [OrderStatus.WAITING_FOR_STORE]: [OrderStatus.STORE_ACCEPTED, OrderStatus.CANCELLED],
  [OrderStatus.STORE_ACCEPTED]: [
    OrderStatus.COURIER_SEARCHING,
    OrderStatus.COURIER_ASSIGNED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.COURIER_SEARCHING]: [
    OrderStatus.COURIER_ASSIGNED,
    OrderStatus.IN_PROGRESS,
    // Belgilangan muddatda hech qanday kuryer javob bermasa — fon
    // vazifasi buyurtmani shu holatga qaytaradi, do'kon qayta urinadi.
    OrderStatus.STORE_ACCEPTED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.COURIER_ASSIGNED]: [
    OrderStatus.IN_PROGRESS,
    OrderStatus.STORE_ACCEPTED,
    OrderStatus.COURIER_SEARCHING,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.IN_PROGRESS]: [
    OrderStatus.COMPLETED,
    // Kuryer buyurtmani qabul qilgan, lekin hali DO'KONDAN OLMAGAN
    // bo'lsa voz kechishi mumkin — buyurtma hovuzga (COURIER_SEARCHING)
    // qaytadi va boshqa kuryerlarga taklif qilinadi. Do'kondan olingandan
    // keyin (pickedUpAt to'lgach) bu yo'l servisda bloklanadi.
    OrderStatus.COURIER_SEARCHING,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.COMPLETED]: [],
  [OrderStatus.CANCELLED]: [],
};

/** Qaysi rol qaysi o'tishni bajara oladi. */
const TRANSITION_ACTORS: Readonly<Partial<Record<OrderStatus, readonly RoleName[]>>> = {
  [OrderStatus.WAITING_FOR_STORE]: [RoleName.CUSTOMER],
  [OrderStatus.STORE_ACCEPTED]: [RoleName.STORE_OWNER, RoleName.COURIER],
  [OrderStatus.COURIER_SEARCHING]: [RoleName.STORE_OWNER, RoleName.COURIER],
  [OrderStatus.COURIER_ASSIGNED]: [RoleName.STORE_OWNER],
  [OrderStatus.IN_PROGRESS]: [RoleName.COURIER],
  [OrderStatus.COMPLETED]: [RoleName.COURIER],
  [OrderStatus.CANCELLED]: [
    RoleName.CUSTOMER,
    RoleName.STORE_OWNER,
    RoleName.COURIER,
    RoleName.ADMIN,
    RoleName.SUPER_ADMIN,
  ],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isTerminal(status: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[status]?.length === 0;
}

/**
 * O'tishni tekshiradi. Ruxsat bo'lmasa xato tashlaydi.
 *
 * @param actorRole `undefined` bo'lsa — server tomonidagi o'tish
 *                  (fon vazifasi yoki ichki tranzaksiya), rol tekshirilmaydi.
 */
export function assertTransition(params: {
  from: OrderStatus;
  to: OrderStatus;
  actorRole?: RoleName;
  orderId: string;
}): void {
  const { from, to, actorRole, orderId } = params;

  if (!canTransition(from, to)) {
    throw new AppError({
      statusCode: 409,
      code: ErrorCode.INVALID_ORDER_TRANSITION,
      message: 'Buyurtma holati bu amalga imkon bermaydi',
      internalDetail: `order=${orderId}: ${from} → ${to} ruxsat etilmagan`,
    });
  }

  if (actorRole === undefined) return; // server o'tishi

  if (to === OrderStatus.STORE_ACCEPTED && actorRole === RoleName.COURIER) {
    if (from !== OrderStatus.COURIER_ASSIGNED) {
      throw AppError.forbidden(
        ErrorCode.FORBIDDEN,
        'Kuryer faqat o\'ziga biriktirilgan buyurtmani rad etish uchungina STORE_ACCEPTED holatiga o\'tkaza oladi',
      );
    }
  }

  // Kuryer buyurtmani hovuzga faqat O'ZI QABUL QILGAN (IN_PROGRESS)
  // holatdan qaytara oladi — voz kechish. Boshqa holatlardan
  // COURIER_SEARCHING ga o'tkazish do'konchining ishi (kuryer chaqirish).
  if (to === OrderStatus.COURIER_SEARCHING && actorRole === RoleName.COURIER) {
    if (from !== OrderStatus.IN_PROGRESS) {
      throw AppError.forbidden(
        ErrorCode.FORBIDDEN,
        'Kuryer faqat o\'zi qabul qilgan buyurtmadan voz kechishi mumkin',
      );
    }
  }

  const allowedActors = TRANSITION_ACTORS[to];

  if (!allowedActors || !allowedActors.includes(actorRole)) {
    throw new AppError({
      statusCode: 403,
      code: ErrorCode.FORBIDDEN,
      message: 'Bu amalni bajarish huquqingiz yo\'q',
      internalDetail:
        `order=${orderId}: "${actorRole}" roli ${to} ga o'tkaza olmaydi ` +
        `(ruxsat: ${allowedActors?.join(',') ?? 'faqat server'})`,
    });
  }
}

/**
 * Mijoz buyurtmani bekor qila oladimi?
 *
 * Faqat do'kon tasdiqlagunga qadar. Keyin do'kon allaqachon mahsulot
 * tayyorlay boshlagan bo'lishi mumkin — bekor qilish uning zarariga
 * bo'ladi. Bu bosqichdan keyin faqat admin bekor qiladi.
 */
export function canCustomerCancel(status: OrderStatus): boolean {
  return (
    status === OrderStatus.NEW || status === OrderStatus.WAITING_FOR_STORE
  );
}
