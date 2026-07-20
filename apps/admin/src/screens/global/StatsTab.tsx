import { EmptyState, StatCard, StatGrid } from '../ui';
import type { BalanceTotals, CourierStat, OverallStats, StoreStat } from '../admin-types';

interface Props {
  overall: OverallStats;
  balances: BalanceTotals;
  couriers: CourierStat[];
  stores: StoreStat[];
}

const uzs = (n: number) => `${Number(n).toLocaleString('uz-UZ')} UZS`;

/** Tizim bo'yicha umumiy ko'rsatkichlar va har bir ishtirokchi kesimi. */
export function StatsTab({ overall, balances, couriers, stores }: Props) {
  return (
    <div>
      <h3 style={{ fontSize: '16px', marginBottom: '12px' }}>Umumiy ko'rsatkichlar</h3>
      <StatGrid>
        <StatCard label="JAMI BUYURTMALAR" value={overall.totalOrders} />
        <StatCard
          label="TUGALLANGANLAR"
          value={overall.completedOrders}
          color="var(--color-success)"
        />
        <StatCard
          label="BEKOR QILINGANLAR"
          value={overall.cancelledOrders}
          color="var(--color-danger)"
        />
        <StatCard label="TUSHUM (REVENUE)" value={uzs(overall.revenue)} small />
        <StatCard
          label="TIZIM KOMISSIYASI (FEES)"
          value={uzs(overall.feesCollected)}
          color="var(--color-accent)"
          small
          span={2}
        />
      </StatGrid>

      <h3 style={{ fontSize: '16px', marginBottom: '12px' }}>💰 Balans statistikasi</h3>
      <StatGrid>
        <StatCard label="DO'KONLAR JAMI BALANSI" value={uzs(balances.totalStoreBalance)} small />
        <StatCard label="KURYERLAR JAMI BALANSI" value={uzs(balances.totalCourierBalance)} small />
      </StatGrid>

      <h3 style={{ fontSize: '16px', marginBottom: '12px' }}>🛵 Kuryerlar statistikasi</h3>
      {couriers.length === 0 ? (
        <EmptyState>Mavjud emas</EmptyState>
      ) : (
        couriers.map((c) => (
          <ParticipantCard
            key={c.id}
            name={c.fullName}
            total={c.totalOrders}
            completed={c.completedOrders}
            moneyLabel="Daromad"
            money={c.earnings}
            balance={c.balance}
          />
        ))
      )}

      <h3 style={{ fontSize: '16px', marginBottom: '12px', marginTop: '20px' }}>
        🏪 Do'konlar statistikasi
      </h3>
      {stores.length === 0 ? (
        <EmptyState>Mavjud emas</EmptyState>
      ) : (
        stores.map((s) => (
          <ParticipantCard
            key={s.id}
            name={s.name}
            total={s.totalOrders}
            completed={s.completedOrders}
            moneyLabel="Tushum"
            money={s.sales}
            balance={s.balance}
          />
        ))
      )}
    </div>
  );
}

/** Kuryer va do'kon kartochkasi bir xil tuzilishga ega. */
function ParticipantCard({
  name,
  total,
  completed,
  moneyLabel,
  money,
  balance,
}: {
  name: string;
  total: number;
  completed: number;
  moneyLabel: string;
  money: number;
  balance: number;
}) {
  return (
    <div className="card-glass" style={{ padding: '12px' }}>
      <h4 style={{ fontWeight: 'bold' }}>{name}</h4>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '8px',
          marginTop: '8px',
          fontSize: '12px',
          color: 'var(--text-secondary)',
        }}
      >
        <div>Jami: {total}</div>
        <div>Tugallangan: {completed}</div>
        <div>
          {moneyLabel}: {uzs(money)}
        </div>
        <div>Balans: {uzs(balance)}</div>
      </div>
    </div>
  );
}
