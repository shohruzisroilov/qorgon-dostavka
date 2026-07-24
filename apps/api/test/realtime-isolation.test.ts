import { describe, expect, it, vi } from 'vitest';
import { OrderStatus, RealtimeEvent, RoleName } from '@qorgon/types';
import { Audience, keysForConnection } from '../src/modules/websocket/audience';
import { WebSocketService } from '../src/modules/websocket/websocket.service';
import {
  RealtimePublisher,
  type OrderSnapshot,
} from '../src/modules/websocket/realtime.publisher';

/**
 * Bu testlar "foydalanuvchi faqat o'ziga tegishli event'larni oladi"
 * talabini qo'riqlaydi.
 *
 * Ular ATAYLAB quyi darajada yozilgan: sizib chiqish odatda biror
 * servisda emas, aynan yo'naltirish qoidasida bo'ladi va uni yuqori
 * darajadagi test payqamaydi.
 */

const logger: any = {
  info: vi.fn(),
  debug: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

/** Yozilgan xabarlarni yig'ib boradigan soxta soket. */
function fakeSocket() {
  const sent: any[] = [];
  return {
    readyState: 1,
    sent,
    send(data: string) {
      sent.push(JSON.parse(data));
    },
    close: vi.fn(),
    on: vi.fn(),
    /** Faqat domen event'lari (PING kabi control freym'larsiz). */
    events: () => sent.filter((f) => typeof f.seq === 'number'),
  };
}

function connect(
  ws: WebSocketService,
  identity: {
    userId: string;
    role: RoleName;
    courierId?: string | null;
    storeId?: string | null;
    neighborhoodId?: string | null;
  },
  resumeFromSeq?: number,
) {
  const socket = fakeSocket();
  const result = ws.register({
    socket: socket as any,
    identity: {
      userId: identity.userId,
      role: identity.role,
      courierId: identity.courierId ?? null,
      storeId: identity.storeId ?? null,
      neighborhoodId: identity.neighborhoodId ?? null,
    },
    // Uzoq muddat — bu testlarda token eskirishi tekshirilmaydi.
    authExpiresAtSeconds: Math.floor(Date.now() / 1000) + 3600,
    resumeFromSeq,
  });
  return { socket, ...result };
}

function snapshot(overrides: Partial<OrderSnapshot> = {}): OrderSnapshot {
  return {
    id: 'order-1',
    orderCode: '483920',
    status: OrderStatus.COURIER_ASSIGNED,
    storeId: 'store-1',
    storeName: 'Qo\'rg\'on Minimarket',
    courierId: 'courier-1',
    courierName: 'Shohruz',
    customerId: 'customer-1',
    customerName: 'Anvar Karimov',
    customerPhone: '+998901234567',
    neighborhoodId: 'hood-1',
    totalAmount: '50000.00',
    deliveryAddress: 'Navoiy ko\'chasi, 12-uy',
    expiresAt: null,
    updatedAt: new Date('2026-07-19T10:00:00Z'),
    ...overrides,
  };
}

describe('keysForConnection — obuna faqat faol roldan hosil bo\'ladi', () => {
  it('kuryer roli do\'kon kalitini olmaydi, hatto storeId biriktirilgan bo\'lsa ham', () => {
    // Bitta odam ham do'konchi, ham kuryer bo'lishi mumkin.
    const keys = keysForConnection({
      userId: 'user-1',
      role: RoleName.COURIER,
      courierId: 'courier-1',
      storeId: 'store-1',
      neighborhoodId: 'hood-1',
    });

    expect(keys.has(Audience.courier('courier-1'))).toBe(true);
    expect(keys.has(Audience.store('store-1'))).toBe(false);
    expect(keys.has(Audience.admins())).toBe(false);
  });

  it('kuryer o\'z mahallasidagi takliflar hovuziga (courier-pool) obuna bo\'ladi', () => {
    const keys = keysForConnection({
      userId: 'user-1',
      role: RoleName.COURIER,
      courierId: 'courier-1',
      storeId: null,
      neighborhoodId: 'hood-1',
    });

    expect(keys.has(Audience.courierPool('hood-1'))).toBe(true);
    // Boshqa mahalla hovuziga emas — takliflar mahalladan chiqmaydi.
    expect(keys.has(Audience.courierPool('hood-2'))).toBe(false);
  });

  it('mijoz roli hech qanday do\'kon/kuryer/admin kalitiga ega emas', () => {
    const keys = keysForConnection({
      userId: 'user-1',
      role: RoleName.CUSTOMER,
      courierId: null,
      storeId: null,
      neighborhoodId: 'hood-1',
    });

    expect([...keys]).toEqual([Audience.user('user-1', RoleName.CUSTOMER)]);
  });

  it('super-admin faqat O\'Z mahallasini oladi, global admin kalitini emas', () => {
    const keys = keysForConnection({
      userId: 'user-1',
      role: RoleName.SUPER_ADMIN,
      courierId: null,
      storeId: null,
      neighborhoodId: 'hood-1',
    });

    expect(keys.has(Audience.neighborhood('hood-1'))).toBe(true);
    expect(keys.has(Audience.neighborhood('hood-2'))).toBe(false);
    expect(keys.has(Audience.admins())).toBe(false);
  });
});

describe('WebSocketService.publish — begona ulanishga yetib bormaydi', () => {
  it('do\'kon event\'i boshqa do\'konga tushmaydi', () => {
    const ws = new WebSocketService(logger);

    const mine = connect(ws, {
      userId: 'u1',
      role: RoleName.STORE_OWNER,
      storeId: 'store-1',
    });
    const other = connect(ws, {
      userId: 'u2',
      role: RoleName.STORE_OWNER,
      storeId: 'store-2',
    });

    ws.publish({
      keys: [Audience.store('store-1')],
      type: RealtimeEvent.STORE_ORDER_RECEIVED,
      data: { orderCode: '111' },
    });

    expect(mine.socket.events()).toHaveLength(1);
    expect(other.socket.events()).toHaveLength(0);
  });

  it('bir xil userId, lekin boshqa rol — event olmaydi', () => {
    const ws = new WebSocketService(logger);

    // Aynan bitta odam: bir tab'da mijoz, boshqasida do'konchi.
    const asCustomer = connect(ws, { userId: 'u1', role: RoleName.CUSTOMER });
    const asStore = connect(ws, {
      userId: 'u1',
      role: RoleName.STORE_OWNER,
      storeId: 'store-1',
    });

    ws.publish({
      keys: [Audience.user('u1', RoleName.CUSTOMER)],
      type: RealtimeEvent.ORDER_CREATED,
      data: {},
    });

    expect(asCustomer.socket.events()).toHaveLength(1);
    expect(asStore.socket.events()).toHaveLength(0);
  });
});

describe('Qayta ulanishda tiklash — bufer boshqalarnikini oshkor qilmaydi', () => {
  it('faqat o\'z auditoriyasidagi va lastSeq dan keyingi event\'lar qaytadi', () => {
    const ws = new WebSocketService(logger);

    // Uchta event: ikkitasi bizniki emas.
    ws.publish({
      keys: [Audience.store('store-1')],
      type: RealtimeEvent.STORE_ORDER_RECEIVED,
      data: { n: 1 },
    });
    ws.publish({
      keys: [Audience.store('store-2')],
      type: RealtimeEvent.STORE_ORDER_RECEIVED,
      data: { n: 2 },
    });
    ws.publish({
      keys: [Audience.store('store-1')],
      type: RealtimeEvent.STORE_ORDER_RECEIVED,
      data: { n: 3 },
    });

    // store-1 uziladi va seq=1 dan keyin qayta ulanadi.
    const rejoined = connect(
      ws,
      { userId: 'u1', role: RoleName.STORE_OWNER, storeId: 'store-1' },
      1,
    );

    expect(rejoined.replayCount).toBe(1);

    rejoined.flushReplay();

    const replayed = rejoined.socket.events();
    expect(replayed).toHaveLength(1);
    expect(replayed[0].data).toEqual({ n: 3 });
  });
});

describe('Replay buferi — taymer tick\'lari uni to\'ldirmaydi', () => {
  it('ORDER_TIMER_TICK buferga yozilmaydi va haqiqiy event\'ni siqib chiqarmaydi', () => {
    const ws = new WebSocketService(logger);
    const publisher = new RealtimePublisher(ws);

    // Muhim event — bu tiklanishi SHART.
    ws.publish({
      keys: [Audience.store('store-1')],
      type: RealtimeEvent.STORE_ORDER_RECEIVED,
      data: { orderCode: '111' },
    });

    // Undan keyin ko'p sonli tick. Ilgari bular buferni to'ldirib,
    // yuqoridagi event'ni undan siqib chiqarardi.
    for (let i = 0; i < 800; i += 1) {
      publisher.timerTick({
        id: `order-${i}`,
        orderCode: String(i),
        customerId: 'customer-1',
        storeId: 'store-1',
        expiresAt: new Date(Date.now() + 60_000),
        remainingSeconds: 60,
      });
    }

    // Do'kon uzilib, eng boshidan qayta ulanadi.
    const rejoined = connect(
      ws,
      { userId: 'u1', role: RoleName.STORE_OWNER, storeId: 'store-1' },
      0,
    );

    rejoined.flushReplay();
    const replayed = rejoined.socket.events();

    // Faqat haqiqiy event tiklanadi, 800 ta tick emas.
    expect(replayed).toHaveLength(1);
    expect(replayed[0].type).toBe(RealtimeEvent.STORE_ORDER_RECEIVED);
  });

  it('tick jonli ulangan clientga baribir yetkaziladi', () => {
    const ws = new WebSocketService(logger);
    const live = connect(ws, { userId: 'u1', role: RoleName.STORE_OWNER, storeId: 'store-1' });

    new RealtimePublisher(ws).timerTick({
      id: 'order-1',
      orderCode: '483920',
      customerId: 'customer-1',
      storeId: 'store-1',
      expiresAt: new Date(Date.now() + 60_000),
      remainingSeconds: 60,
    });

    // Buferga tushmasligi — yetkazilmasligi degani EMAS.
    expect(live.socket.events()).toHaveLength(1);
    expect(live.socket.events()[0].type).toBe(RealtimeEvent.ORDER_TIMER_TICK);
  });
});

describe('RealtimePublisher — payload qabul qiluvchiga qarab kesiladi', () => {
  it('biriktirilgan, lekin hali qabul qilmagan kuryer mijoz kontaktini ko\'rmaydi', () => {
    const ws = new WebSocketService(logger);

    const courier = connect(ws, {
      userId: 'u-courier',
      role: RoleName.COURIER,
      courierId: 'courier-1',
    });
    const store = connect(ws, {
      userId: 'u-store',
      role: RoleName.STORE_OWNER,
      storeId: 'store-1',
    });

    new RealtimePublisher(ws).courierAssigned(
      snapshot({ status: OrderStatus.COURIER_ASSIGNED }),
    );

    const toCourier = courier.socket.events()[0].data;
    expect(toCourier.customerPhone).toBeNull();
    expect(toCourier.customerName).toBeNull();
    expect(toCourier.deliveryAddress).toBeNull();
    // Ishga kerak bo'lgan ma'lumot esa yetkaziladi.
    expect(toCourier.storeName).toBe('Qo\'rg\'on Minimarket');

    // Do'kon esa mijozni ko'radi — buyurtmani tayyorlash uchun kerak.
    const toStore = store.socket.events()[0].data;
    expect(toStore.customerPhone).toBe('+998901234567');
  });

  it('qabul qilgandan keyin kuryerga kontakt ochiladi', () => {
    const ws = new WebSocketService(logger);

    const courier = connect(ws, {
      userId: 'u-courier',
      role: RoleName.COURIER,
      courierId: 'courier-1',
    });

    new RealtimePublisher(ws).courierAccepted(
      snapshot({ status: OrderStatus.IN_PROGRESS }),
    );

    const toCourier = courier.socket.events()[0].data;
    expect(toCourier.customerPhone).toBe('+998901234567');
    expect(toCourier.deliveryAddress).toBe('Navoiy ko\'chasi, 12-uy');
  });

  it('balans event\'i faqat egasiga boradi', () => {
    const ws = new WebSocketService(logger);

    const owner = connect(ws, {
      userId: 'u1',
      role: RoleName.STORE_OWNER,
      storeId: 'store-1',
    });
    const rival = connect(ws, {
      userId: 'u2',
      role: RoleName.STORE_OWNER,
      storeId: 'store-2',
    });

    new RealtimePublisher(ws).balanceChanged({
      balanceId: 'bal-1',
      storeId: 'store-1',
      courierId: null,
      delta: '-2000',
      amount: '43000',
      currency: 'UZS',
      reason: 'COMMISSION',
      isSufficient: true,
      occurredAt: new Date().toISOString(),
    });

    expect(owner.socket.events()).toHaveLength(1);
    expect(rival.socket.events()).toHaveLength(0);
  });

  it('taklif olinganda mahalladagi BOSHQA kuryer hovuz signalini oladi', () => {
    const ws = new WebSocketService(logger);

    // courier-1 taklifni qabul qiladi; courier-2 o'sha mahallada, hali
    // ochiq ilovada taklifni ko'rib turibdi; courier-3 boshqa mahallada.
    const accepting = connect(ws, {
      userId: 'u-c1', role: RoleName.COURIER, courierId: 'courier-1', neighborhoodId: 'hood-1',
    });
    const other = connect(ws, {
      userId: 'u-c2', role: RoleName.COURIER, courierId: 'courier-2', neighborhoodId: 'hood-1',
    });
    const otherHood = connect(ws, {
      userId: 'u-c3', role: RoleName.COURIER, courierId: 'courier-3', neighborhoodId: 'hood-2',
    });

    // SEARCHING → IN_PROGRESS: buyurtma endi courier-1 niki.
    new RealtimePublisher(ws).statusChanged({
      order: snapshot({
        status: OrderStatus.IN_PROGRESS,
        courierId: 'courier-1',
        neighborhoodId: 'hood-1',
      }),
      fromStatus: OrderStatus.COURIER_SEARCHING,
    });

    const poolEventsFor = (c: ReturnType<typeof connect>) =>
      c.socket.events().filter((e) => e.type === RealtimeEvent.COURIER_POOL_CHANGED);

    // Boshqa kuryer (o'sha mahalla) signalni oladi — taklif ro'yxatidan
    // yo'qolishi uchun ro'yxatini yangilaydi.
    expect(poolEventsFor(other)).toHaveLength(1);
    expect(poolEventsFor(other)[0].data).toEqual({ neighborhoodId: 'hood-1' });

    // Qabul qilgan kuryer ham hovuzda — signalni oladi (zararsiz refetch).
    expect(poolEventsFor(accepting)).toHaveLength(1);

    // Boshqa MAHALLA kuryeri bu signalni OLMAYDI.
    expect(poolEventsFor(otherHood)).toHaveLength(0);
  });

  it('hovuzga aloqasi yo\'q o\'tish (IN_PROGRESS → COMPLETED) signal yubormaydi', () => {
    const ws = new WebSocketService(logger);
    const courier = connect(ws, {
      userId: 'u-c1', role: RoleName.COURIER, courierId: 'courier-1', neighborhoodId: 'hood-1',
    });

    new RealtimePublisher(ws).statusChanged({
      order: snapshot({
        status: OrderStatus.COMPLETED,
        courierId: 'courier-1',
        neighborhoodId: 'hood-1',
      }),
      fromStatus: OrderStatus.IN_PROGRESS,
    });

    expect(
      courier.socket.events().filter((e) => e.type === RealtimeEvent.COURIER_POOL_CHANGED),
    ).toHaveLength(0);
  });

  it('rad etgan kuryer xabarni oladi, garchi u endi biriktirilmagan bo\'lsa ham', () => {
    const ws = new WebSocketService(logger);

    const rejected = connect(ws, {
      userId: 'u-courier',
      role: RoleName.COURIER,
      courierId: 'courier-1',
    });

    // Rad etishdan keyin buyurtmada courierId allaqachon null.
    new RealtimePublisher(ws).courierRejected(
      snapshot({ courierId: null, courierName: null, status: OrderStatus.STORE_ACCEPTED }),
      'courier-1',
    );

    // Buyurtma uning ro'yxatidan yo'qolishi uchun xabar yetishi shart.
    expect(rejected.socket.events()).toHaveLength(1);
    expect(rejected.socket.events()[0].type).toBe(RealtimeEvent.COURIER_ORDER_REJECTED);
  });
});
