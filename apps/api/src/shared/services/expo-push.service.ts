export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: string;
  priority?: 'default' | 'normal' | 'high';
  badge?: number;
  channelId?: string;
  categoryId?: string;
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
            sound: m.sound ?? 'default',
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
      }
    } catch (error) {
      console.error('[ExpoPushService] Push request failed:', error);
    }
  }
}
