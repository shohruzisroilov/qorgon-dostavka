import { useState } from 'react';
import {
  Card,
  EmptyState,
  ErrorState,
  ListSkeleton,
  LoadingAnnouncer,
  Money,
  Screen,
  Section,
  SegmentedControl,
  Skeleton,
} from '@qorgon/design';
import { Glyph } from './shared';
import { formatDateTime } from './OrderDetails';
import { useBackButton } from '../telegram/useTelegramButtons';

type TxFilter = 'all' | 'in' | 'out';

const TX_FILTERS = [
  { value: 'all' as const, label: 'Hammasi' },
  { value: 'in' as const, label: 'Kirim' },
  { value: 'out' as const, label: 'Chiqim' },
];

export interface BalanceTx {
  id: string;
  type: string;
  direction: 'CREDIT' | 'DEBIT';
  amount: string;
  balanceAfter: string;
  note?: string | null;
  relatedOrderId?: string | null;
  createdAt: string;
}

export interface BalanceScreenProps {
  balance: {
    amount: string;
    currency: string;
    minThreshold: string;
    isSufficient: boolean;
  } | null;
  transactions: BalanceTx[];
  loading: boolean;
  error: string | null;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onBack: () => void;
  onRetry: () => void;
  onOpenOrder?: (orderId: string) => void;
}

/**
 * Balans.
 *
 * Chegara indikatori — bu bezak emas. Balans chegaradan pastga tushsa,
 * do'kon yangi buyurtma qabul qila olmaydi va kuryerga buyurtma
 * berilmaydi. Foydalanuvchi bu chegaraga qanchalik yaqinligini
 * summani o'qib hisoblab o'tirmasligi kerak.
 */
export function BalanceScreen({
  balance,
  transactions,
  loading,
  error,
  hasMore,
  loadingMore,
  onLoadMore,
  onBack,
  onRetry,
  onOpenOrder,
}: BalanceScreenProps) {
  const [filter, setFilter] = useState<TxFilter>('all');
  useBackButton(onBack);

  const filtered = transactions.filter((tx) => {
    if (filter === 'in') return tx.direction === 'CREDIT';
    if (filter === 'out') return tx.direction === 'DEBIT';
    return true;
  });

  if (error) {
    return (
      <Screen>
        <h1 className="app-top__greeting">Balans</h1>
        <ErrorState description={error ?? undefined} onRetry={onRetry} />
      </Screen>
    );
  }

  return (
    <Screen>
      <h1 className="app-top__greeting">Balans</h1>

      <Card>
        {loading || !balance ? (
          <>
            <Skeleton width="55%" height={30} />
            <div style={{ height: 10 }} />
            <Skeleton width="35%" height={13} />
          </>
        ) : (
          <div className="qd-stack">
            <Money amount={balance.amount} currency={balance.currency} size="lg" />

            <ThresholdBar amount={balance.amount} threshold={balance.minThreshold} />

            <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
              {balance.isSufficient ? (
                <>
                  Minimal chegara <Money amount={balance.minThreshold} currency="" />
                </>
              ) : (
                <span style={{ color: 'var(--stop)' }}>
                  Chegaradan past — yangi buyurtma qabul qilinmaydi. Balansni to'ldirish
                  uchun administratorga murojaat qiling.
                </span>
              )}
            </p>
          </div>
        )}
      </Card>

      <Section title="Tranzaksiyalar">
        <SegmentedControl
          label="Tranzaksiya filtri"
          value={filter}
          options={TX_FILTERS}
          onChange={setFilter}
        />

        {loading ? (
          <>
            <LoadingAnnouncer />
            <Card>
              <ListSkeleton rows={5} />
            </Card>
          </>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Glyph.Wallet />}
            title={filter === 'all' ? 'Hali tranzaksiya yo\'q' : 'Bu filtrga mos yozuv yo\'q'}
            description={
              filter === 'all'
                ? 'To\'ldirish va komissiya yozuvlari shu yerda ko\'rinadi.'
                : undefined
            }
            {...(filter !== 'all'
              ? { action: { label: 'Filtrni tozalash', onClick: () => setFilter('all') } }
              : {})}
          />
        ) : (
          <>
            <Card>
              {filtered.map((tx) => {
                const signed = tx.direction === 'DEBIT' ? `-${tx.amount}` : tx.amount;
                const clickable = !!(tx.relatedOrderId && onOpenOrder);

                return (
                  <div
                    key={tx.id}
                    className="qd-row"
                    onClick={
                      clickable ? () => onOpenOrder!(tx.relatedOrderId!) : undefined
                    }
                    style={clickable ? { cursor: 'pointer' } : undefined}
                  >
                    <span className="qd-stack" style={{ gap: 3, alignItems: 'flex-start' }}>
                      <span style={{ fontWeight: 600, fontSize: 'var(--text-label)' }}>
                        {txLabel(tx.type, tx.direction === 'CREDIT')}
                      </span>
                      <span className="qd-muted" style={{ fontSize: 'var(--text-caption)' }}>
                        {formatDateTime(tx.createdAt)}
                        {/* Eski yozuvlardagi xom inglizcha zaxira izoh — sarlavha takrori. */}
                        {tx.note && tx.note !== 'Admin adjustment' ? ` · ${tx.note}` : ''}
                      </span>
                    </span>

                    <span className="qd-stack" style={{ gap: 3, alignItems: 'flex-end' }}>
                      <Money amount={signed} currency="" signed />
                      <span className="qd-muted" style={{ fontSize: 'var(--text-caption)' }}>
                        qoldiq <Money amount={tx.balanceAfter} currency="" />
                      </span>
                    </span>
                  </div>
                );
              })}
            </Card>

            {hasMore && onLoadMore && (
              <button
                type="button"
                className="qd-btn qd-btn--secondary qd-btn--block"
                style={{ marginTop: 12 }}
                disabled={loadingMore}
                onClick={onLoadMore}
              >
                {loadingMore ? 'Yuklanmoqda...' : 'Ko\'proq ko\'rsatish'}
              </button>
            )}
          </>
        )}
      </Section>
    </Screen>
  );
}

/**
 * Chegaraga nisbatan to'ldirilganlik.
 *
 * To'liq shkala = chegaraning ikki barobari. Bu ataylab: chegara
 * chizig'i har doim o'rtada turadi, ya'ni "yarmidan past" darhol
 * "muammo" deb o'qiladi.
 */
function ThresholdBar({ amount, threshold }: { amount: string; threshold: string }) {
  const value = Number(amount) || 0;
  const min = Number(threshold) || 0;
  const scale = Math.max(min * 2, 1);
  const pct = Math.min(100, Math.round((value / scale) * 100));
  const low = value < min;

  return (
    <div
      className="threshold-bar"
      role="meter"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={scale}
      aria-label="Balansning minimal chegaraga nisbati"
    >
      <div
        className={['threshold-bar__fill', low && 'threshold-bar__fill--low']
          .filter(Boolean)
          .join(' ')}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function txLabel(type: string, incoming: boolean): string {
  switch (type) {
    case 'TOPUP':
      return 'To\'ldirish';
    case 'ORDER_FEE':
      return 'Buyurtma komissiyasi';
    case 'ADMIN_ADJUSTMENT':
      // "Tuzatish" pul qo'shilganini ham, yechilganini ham anglatardi.
      return incoming ? 'Administrator to\'ldirdi' : 'Administrator yechdi';
    default:
      return type;
  }
}
