/**
 * Chuqur tahlil hisob-kitoblari — SOF funksiyalar.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bazadan ajratilgan
 *
 *  Bu yerdagi qoidalar biznesga tegishli va ular jimgina noto'g'ri
 *  bo'lib qolishi mumkin: "kuryer topilmadi" ni qaysi maydondan
 *  bilamiz, o'rtacha vaqtga tugallanmagan buyurtma kiradimi, bir
 *  kunning chegarasi qayerda. Bularni Prisma so'rovi ichida yozsak,
 *  sinash uchun butun boshli baza kerak bo'lardi.
 *
 *  Shuning uchun route faqat MA'LUMOT OLADI, hisoblashni esa shu
 *  fayldagi funksiyalar bajaradi — ularni oddiy massiv bilan sinash
 *  mumkin.
 * ══════════════════════════════════════════════════════════════════════
 */

/** O'zbekiston yil bo'yi UTC+5, yozgi vaqt yo'q. */
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/**
 * Hisob uchun kerak bo'ladigan buyurtma maydonlari.
 *
 * `Decimal` EMAS, oddiy `number`: o'girish route tomonda bajariladi,
 * bu fayl esa Prisma turlariga bog'lanmaydi.
 */
export interface InsightOrder {
  storeId: string;
  courierId: string | null;
  customerId: string;
  status: string;
  createdAt: Date;
  confirmedAt: Date | null;
  pickedUpAt: Date | null;
  deliveredAt: Date | null;
  completedAt: Date | null;
  courierSearchFailedAt: Date | null;
  totalAmount: number;
  subtotalAmount: number;
  deliveryFee: number;
}

/** Bosqich davomiyligi: o'rtacha ham, mediana ham. */
export interface DurationStat {
  /** Mediana — asosiy ko'rsatkich. */
  medianMinutes: number | null;
  /** O'rtacha — bitta uzoq buyurtma uni sezilarli siljitadi. */
  avgMinutes: number | null;
  /** Nechta buyurtma hisobga olindi (ikkala vaqt belgisi ham bor). */
  sampleSize: number;
}

/**
 * Ikki vaqt belgisi orasidagi daqiqalar.
 *
 * MANFIY natija tashlab yuboriladi. Bu nazariy jihatdan bo'lmasligi
 * kerak, lekin amalda uchraydi: qo'lda tuzatilgan yozuv yoki server
 * soati siljishi. Bitta manfiy qiymat o'rtachani buzib yuboradi.
 */
function minutesBetween(from: Date | null, to: Date | null): number | null {
  if (!from || !to) return null;

  const diff = (to.getTime() - from.getTime()) / 60000;
  return diff >= 0 ? diff : null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (sorted[middle - 1]! + sorted[middle]!) / 2
    : sorted[middle]!;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

/** Bir xonagacha yaxlitlash — panelda `12.3 daqiqa` ko'rinishi uchun. */
function round1(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

function durationStat(values: number[]): DurationStat {
  return {
    medianMinutes: round1(median(values)),
    avgMinutes: round1(average(values)),
    sampleSize: values.length,
  };
}

/**
 * Bosqichma-bosqich vaqt ko'rsatkichlari.
 *
 * Har bosqich O'ZI hisoblanadi va bir-birini kutmaydi: kuryer
 * yetkazgan, lekin do'kon tasdiqlash vaqti yozilmagan buyurtma
 * yetkazish o'rtachasiga baribir kiradi. Aks holda bitta bo'sh maydon
 * butun qatorni hisobdan chiqarardi.
 */
export function computeTiming(orders: InsightOrder[]): {
  storeResponse: DurationStat;
  pickup: DurationStat;
  delivery: DurationStat;
  total: DurationStat;
} {
  const storeResponse: number[] = [];
  const pickup: number[] = [];
  const delivery: number[] = [];
  const total: number[] = [];

  for (const order of orders) {
    const push = (target: number[], value: number | null) => {
      if (value !== null) target.push(value);
    };

    // Mijoz bosgandan do'kon tasdiqlagunicha.
    push(storeResponse, minutesBetween(order.createdAt, order.confirmedAt));
    // Do'kon tasdiqlagandan kuryer do'kondan olgunicha.
    push(pickup, minutesBetween(order.confirmedAt, order.pickedUpAt));
    // Kuryer do'kondan olgandan mijozga yetkazgunicha.
    push(delivery, minutesBetween(order.pickedUpAt, order.deliveredAt));
    // To'liq sikl — faqat tugallangan buyurtmalar uchun ma'noli.
    push(total, minutesBetween(order.createdAt, order.completedAt));
  }

  return {
    storeResponse: durationStat(storeResponse),
    pickup: durationStat(pickup),
    delivery: durationStat(delivery),
    total: durationStat(total),
  };
}

export interface StoreReliability {
  id: string;
  name: string;
  totalOrders: number;
  completedOrders: number;
  /** Do'kon umuman tasdiqlamagan buyurtmalar (javob bermadi yoki rad etdi). */
  unconfirmedOrders: number;
  /** `unconfirmedOrders / totalOrders`, foizda. */
  failureRate: number;
  responseMinutes: DurationStat;
}

/**
 * Do'konlar bo'yicha ishonchlilik va javob tezligi.
 *
 * "Tasdiqlamagan" ni `confirmedAt === null` orqali aniqlaymiz, izoh
 * matnidan EMAS. Izohlar erkin yoziladi va ular o'zgarganda tahlil
 * jimgina noto'g'ri bo'lib qolardi; `confirmedAt` esa oqimning
 * o'zidan kelib chiqadi.
 */
export function computeStoreReliability(
  orders: InsightOrder[],
  storeNames: Map<string, string>,
): StoreReliability[] {
  const byStore = new Map<
    string,
    { total: number; completed: number; unconfirmed: number; response: number[] }
  >();

  for (const order of orders) {
    let row = byStore.get(order.storeId);
    if (!row) {
      row = { total: 0, completed: 0, unconfirmed: 0, response: [] };
      byStore.set(order.storeId, row);
    }

    row.total += 1;
    if (order.status === 'COMPLETED') row.completed += 1;

    const responseMinutes = minutesBetween(order.createdAt, order.confirmedAt);
    if (responseMinutes !== null) row.response.push(responseMinutes);

    // Faqat YAKUNLANGAN buyurtmalar ayblanadi: hali kutayotgan
    // buyurtmada `confirmedAt` bo'lmasligi normal holat.
    if (order.status === 'CANCELLED' && order.confirmedAt === null) row.unconfirmed += 1;
  }

  return [...byStore.entries()]
    .map(([id, row]) => ({
      id,
      name: storeNames.get(id) ?? "Noma'lum do'kon",
      totalOrders: row.total,
      completedOrders: row.completed,
      unconfirmedOrders: row.unconfirmed,
      failureRate: row.total ? Math.round((row.unconfirmed / row.total) * 1000) / 10 : 0,
      responseMinutes: durationStat(row.response),
    }))
    .sort((a, b) => b.failureRate - a.failureRate || b.totalOrders - a.totalOrders);
}

export interface LossBreakdown {
  /** Kuryer qidiruvi kamida bir marta natijasiz tugagan buyurtmalar. */
  courierNotFound: number;
  /** Do'kon tasdiqlamay turib bekor bo'lgan. */
  storeNeverConfirmed: number;
  /** Tasdiqlangan, lekin kuryer olishidan oldin bekor bo'lgan. */
  cancelledBeforePickup: number;
  /** Kuryer yo'lda ekanida bekor bo'lgan — eng qimmat yo'qotish. */
  cancelledInTransit: number;
  /** Jami bekor qilinganlar. */
  cancelledTotal: number;
}

/**
 * Yo'qotishlar — buyurtma qayerda uzilganini ko'rsatadi.
 *
 * Bosqichlar ustma-ust TUSHMAYDI: har bekor qilingan buyurtma aynan
 * bitta guruhga tushadi (qayergacha yetgan bo'lsa). `courierNotFound`
 * esa alohida o'lchov — u bekor qilingan bo'lishi ham, do'kon qayta
 * chaqirib muvaffaqiyatli tugagan bo'lishi ham mumkin.
 */
export function computeLosses(orders: InsightOrder[]): LossBreakdown {
  const losses: LossBreakdown = {
    courierNotFound: 0,
    storeNeverConfirmed: 0,
    cancelledBeforePickup: 0,
    cancelledInTransit: 0,
    cancelledTotal: 0,
  };

  for (const order of orders) {
    if (order.courierSearchFailedAt) losses.courierNotFound += 1;

    if (order.status !== 'CANCELLED') continue;

    losses.cancelledTotal += 1;

    if (!order.confirmedAt) losses.storeNeverConfirmed += 1;
    else if (!order.pickedUpAt) losses.cancelledBeforePickup += 1;
    else losses.cancelledInTransit += 1;
  }

  return losses;
}

export interface DailyPoint {
  /** `YYYY-MM-DD`, O'zbekiston vaqti bo'yicha. */
  date: string;
  orders: number;
  completed: number;
  cancelled: number;
  revenue: number;
}

/**
 * Kunlik trend.
 *
 * Buyurtmasiz kunlar ham qatorda TURADI (nol bilan). Aks holda
 * grafikda 5-avgust bilan 9-avgust yonma-yon chizilib, oradagi
 * to'rt kunlik to'xtash umuman ko'rinmasdi.
 *
 * Kun chegarasi O'zbekiston vaqti bo'yicha: kechqurun 23:30 dagi
 * buyurtma UTC bo'yicha ertangi kunga tushib ketardi.
 */
export function computeDaily(orders: InsightOrder[], from?: Date, to?: Date): DailyPoint[] {
  const dayKey = (date: Date): string =>
    new Date(date.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);

  const byDay = new Map<string, DailyPoint>();

  const ensure = (key: string): DailyPoint => {
    let point = byDay.get(key);
    if (!point) {
      point = { date: key, orders: 0, completed: 0, cancelled: 0, revenue: 0 };
      byDay.set(key, point);
    }
    return point;
  };

  for (const order of orders) {
    const point = ensure(dayKey(order.createdAt));
    point.orders += 1;
    if (order.status === 'COMPLETED') {
      point.completed += 1;
      point.revenue += order.totalAmount;
    }
    if (order.status === 'CANCELLED') point.cancelled += 1;
  }

  // Bo'sh kunlarni to'ldirish uchun chegaralar kerak. Davr berilmagan
  // bo'lsa, mavjud ma'lumotning o'zi chegara bo'ladi.
  const keys = [...byDay.keys()].sort();
  const startKey = from ? dayKey(from) : keys[0];
  const endKey = to ? dayKey(to) : keys[keys.length - 1];

  if (!startKey || !endKey || startKey > endKey) {
    return keys.map((key) => byDay.get(key)!);
  }

  const result: DailyPoint[] = [];
  const cursor = new Date(`${startKey}T00:00:00.000Z`);
  const end = new Date(`${endKey}T00:00:00.000Z`);

  // Juda uzoq davrda grafik o'qilmay qoladi va javob shishadi —
  // bir yildan uzun oraliqni to'ldirmaymiz.
  const MAX_DAYS = 366;
  for (let i = 0; cursor <= end && i < MAX_DAYS; i += 1) {
    result.push(ensure(cursor.toISOString().slice(0, 10)));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return result;
}

export interface MoneyStat {
  /** Tugallangan buyurtmalarning umumiy summasi. */
  revenue: number;
  /** O'rtacha chek — tugallangan buyurtmalar bo'yicha. */
  avgOrderValue: number | null;
  /** Yetkazish haqi jami. */
  deliveryFees: number;
  completedOrders: number;
}

export function computeMoney(orders: InsightOrder[]): MoneyStat {
  let revenue = 0;
  let deliveryFees = 0;
  let completedOrders = 0;

  for (const order of orders) {
    if (order.status !== 'COMPLETED') continue;

    completedOrders += 1;
    revenue += order.totalAmount;
    deliveryFees += order.deliveryFee;
  }

  return {
    revenue,
    deliveryFees,
    completedOrders,
    avgOrderValue: completedOrders ? Math.round(revenue / completedOrders) : null,
  };
}

export interface CustomerLoyalty {
  /** Davrda kamida bitta buyurtma bergan mijozlar. */
  activeCustomers: number;
  /** Ulardan bir martadan ko'p buyurtma berganlari. */
  repeatCustomers: number;
  /** `repeatCustomers / activeCustomers`, foizda. */
  repeatRate: number;
  /** O'rtacha nechta buyurtma bergan. */
  ordersPerCustomer: number | null;
}

/**
 * Qaytgan mijozlar ulushi.
 *
 * Yetkazib berish biznesida eng muhim ko'rsatkichlardan biri: yangi
 * mijoz jalb qilish qimmat, qaytgan mijoz esa tekin. Bu raqam pasaysa
 * — xizmat sifatida muammo bor, garchi buyurtmalar soni o'sayotgan
 * bo'lsa ham.
 *
 * Faqat TUGALLANGAN buyurtmalar sanaladi: bekor bo'lgan buyurtma
 * mijozning qaytganini bildirmaydi.
 */
export function computeCustomerLoyalty(orders: InsightOrder[]): CustomerLoyalty {
  const byCustomer = new Map<string, number>();

  for (const order of orders) {
    if (order.status !== 'COMPLETED') continue;
    byCustomer.set(order.customerId, (byCustomer.get(order.customerId) ?? 0) + 1);
  }

  const counts = [...byCustomer.values()];
  const activeCustomers = counts.length;
  const repeatCustomers = counts.filter((n) => n > 1).length;
  const totalOrders = counts.reduce((acc, n) => acc + n, 0);

  return {
    activeCustomers,
    repeatCustomers,
    repeatRate: activeCustomers
      ? Math.round((repeatCustomers / activeCustomers) * 1000) / 10
      : 0,
    ordersPerCustomer: activeCustomers
      ? Math.round((totalOrders / activeCustomers) * 10) / 10
      : null,
  };
}

/**
 * Buyurtma voronkasi — qaysi bosqichda turibdi.
 *
 * Bu "o'tish darajasi" emas, HOZIRGI taqsimot: buyurtma bir vaqtning
 * o'zida bitta statusda bo'ladi. Voronka sifatida o'qilishi uchun
 * statuslar oqim tartibida qaytariladi.
 */
export function computeFunnel(orders: InsightOrder[]): Array<{ status: string; count: number }> {
  const ORDER_FLOW = [
    'NEW',
    'WAITING_FOR_STORE',
    'STORE_ACCEPTED',
    'COURIER_SEARCHING',
    'COURIER_ASSIGNED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
  ];

  const counts = new Map<string, number>();
  for (const order of orders) {
    counts.set(order.status, (counts.get(order.status) ?? 0) + 1);
  }

  return ORDER_FLOW.map((status) => ({ status, count: counts.get(status) ?? 0 }));
}

/**
 * Bekor qilish izohini guruhlash uchun soddalashtiradi.
 *
 * Izohlar erkin matn: `"Admin bekor qildi. Sabab: mijoz javob bermadi"`.
 * Xom holda guruhlasak, har bir izoh o'zicha qatorda turardi va
 * jadval foydasiz bo'lardi. Sabab qismini kesib tashlaymiz — KIM
 * bekor qilgani qoladi, bu esa asosiy savol.
 */
export function normalizeCancelNote(note: string | null | undefined): string {
  if (!note) return "Sabab ko'rsatilmagan";

  const [head] = note.split(/\.\s*Sabab:/);
  return (head ?? note).trim().replace(/\.$/, '');
}
