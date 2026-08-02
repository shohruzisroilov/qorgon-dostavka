export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  /** `null` — jim xabar (ovozsiz). */
  sound?: string | null;
  priority?: 'default' | 'normal' | 'high';
  badge?: number;
  channelId?: string;
  categoryId?: string;
}

/**
 * Xabar javob talab qiladimi yoki shunchaki ma'lumotmi.
 *
 * `new-order` — do'konchiga yangi buyurtma, kuryerga yangi taklif.
 * Faqat shu ikkisida ovoz chalinadi: muddat ketmoqda va odam ekranga
 * qaramayotgan bo'lishi mumkin.
 *
 * `info` — bekor qilish, rad etish, muddat tugashi, balans. Bular
 * sodir bo'lib BO'LGAN ishlar; ovoz bilan chaqirish buyurtma
 * signalining ma'nosini yo'qotardi.
 */
export type PushKind = 'new-order' | 'info';

/**
 * `PushKind` ni Expo maydonlariga aylantiradi.
 *
 * Android'da ovoz KANALning xossasi — `sound: null` yolg'iz yetarli
 * emas, xabar jim kanaldan chiqishi kerak. Kanal nomlari ilovadagi
 * `initNotifications()` bilan bir xil bo'lishi shart.
 */
export function pushChannel(kind: PushKind): Pick<
  ExpoPushMessage,
  'sound' | 'priority' | 'channelId'
> {
  return kind === 'new-order'
    ? { sound: 'order_alert.mp3', priority: 'high', channelId: 'orders' }
    : { sound: null, priority: 'default', channelId: 'updates' };
}

/**
 * Expo Push Notifications Servisi.
 *
 * `https://exp.host/--/api/v2/push/send` endpointiga so'rov yuboradi.
 * Ilova yopiq bo'lsa ham Google (FCM) va Apple (APNs) orqali telefonga
 * push-xabar, ovoz va tebranish yetkaziladi.
 */
export class ExpoPushService {
  private static readonly EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

  /**
   * Bitta yoki bir nechta Expo Push tokenlariga bildirishnoma yuboradi.
   */
  public static async sendPushNotifications(messages: ExpoPushMessage[]): Promise<void> {
    const validMessages = messages.filter((m) => Boolean(m.to && m.to.startsWith('ExponentPushToken[')));
    if (validMessages.length === 0) return;

    try {
      const response = await fetch(this.EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
        },
        body: JSON.stringify(
          validMessages.map((m) => ({
            to: m.to,
            // `undefined` — kalit umuman berilmagan, sukut ishlaydi.
            // `null` — ATAYLAB jim; uni `'default'` ga aylantirish
            // jim xabarni ovozli qilib qo'yardi.
            sound: m.sound === undefined ? 'default' : m.sound,
            title: m.title,
            body: m.body,
            data: m.data,
            priority: m.priority ?? 'high',
            channelId: m.channelId ?? 'orders',
            _displayInForeground: true,
          })),
        ),
      });

      if (!response.ok) {
        console.warn('[ExpoPushService] Failed to send push:', response.statusText);
        return;
      }

      // ══════════════════════════════════════════════════════════════
      //  200 — bu "YETKAZILDI" DEGANI EMAS.
      //
      //  Expo har bir xabar uchun alohida natija qaytaradi va HTTP
      //  kodi baribir 200 bo'ladi. Ya'ni `DeviceNotRegistered` yoki
      //  FCM sozlanmaganidagi `InvalidCredentials` shu tanada
      //  yashiringan bo'ladi.
      //
      //  Ilgari javob tanasi umuman o'qilmasdi: pushlar jimgina
      //  yo'qolar, log'da esa hech narsa ko'rinmasdi.
      // ══════════════════════════════════════════════════════════════
      const body = (await response.json()) as {
        data?: Array<{ status: string; message?: string; details?: { error?: string } }>;
      };

      for (const ticket of body.data ?? []) {
        if (ticket.status === 'error') {
          console.warn(
            '[ExpoPushService] Push rad etildi:',
            ticket.details?.error ?? 'noma\'lum',
            ticket.message ?? '',
          );
        }
      }
    } catch (error) {
      console.error('[ExpoPushService] Push request failed:', error);
    }
  }
}
