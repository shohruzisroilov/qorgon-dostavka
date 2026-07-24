import {
  Card,
  ErrorState,
  LoadingAnnouncer,
  Money,
  Screen,
  Section,
  Skeleton,
} from '@qorgon/design';
import { useBackButton } from '../telegram/useTelegramButtons';

export interface EarningsPeriod {
  count: number;
  amount: string;
}

export interface EarningsStats {
  today: EarningsPeriod;
  month: EarningsPeriod;
  year: EarningsPeriod;
}

export interface EarningsScreenProps {
  /** 'courier' — daromad; 'store' — savdo. Faqat sarlavha/yozuvlar farq qiladi. */
  mode: 'courier' | 'store';
  stats: EarningsStats | null;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onRetry: () => void;
}

/**
 * Daromad/savdo statistikasi — kunlik, oylik, yillik.
 *
 * Ma'lumot serverda hisoblanadi (`/courier/analytics`, `/store/analytics`):
 * mijoz brauzerida yig'ib bo'lmaydi, chunki u faqat oxirgi sahifadagi
 * buyurtmalarni ko'radi. Bu yerda faqat ko'rsatamiz.
 */
export function EarningsScreen({ mode, stats, loading, error, onBack, onRetry }: EarningsScreenProps) {
  useBackButton(onBack);

  const title = mode === 'store' ? 'Savdo statistikasi' : 'Daromadim';
  // Do'kon uchun "buyurtma", kuryer uchun "yetkazish" — ikkalasi ham son.
  const unit = mode === 'store' ? 'buyurtma' : 'yetkazish';

  if (error) {
    return (
      <Screen>
        <h1 className="app-top__greeting">{title}</h1>
        <ErrorState description={error ?? undefined} onRetry={onRetry} />
      </Screen>
    );
  }

  const periods: Array<{ key: keyof EarningsStats; label: string }> = [
    { key: 'today', label: 'Bugun' },
    { key: 'month', label: 'Bu oy' },
    { key: 'year', label: 'Bu yil' },
  ];

  return (
    <Screen>
      <h1 className="app-top__greeting">{title}</h1>

      {loading || !stats ? (
        <>
          <LoadingAnnouncer />
          {periods.map((p) => (
            <Card key={p.key}>
              <Skeleton width="40%" height={14} />
              <div style={{ height: 10 }} />
              <Skeleton width="60%" height={26} />
            </Card>
          ))}
        </>
      ) : (
        <Section>
          {periods.map(({ key, label }) => {
            const period = stats[key];
            return (
              <Card key={key}>
                <div className="qd-stack" style={{ gap: 'var(--sp-2)' }}>
                  <span className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
                    {label}
                  </span>
                  <Money amount={period.amount} size="lg" />
                  <span className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
                    {period.count} ta {unit}
                  </span>
                </div>
              </Card>
            );
          })}
        </Section>
      )}
    </Screen>
  );
}
