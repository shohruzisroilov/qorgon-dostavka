import { Card, Row, Col } from 'antd';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend
} from 'recharts';
import { EmptyState, StatCard } from '../ui';
import { formatMoney, formatMoneyWithCurrency } from '@qorgon/shared';
import type { BalanceTotals, CourierStat, OverallStats, StoreStat } from '../admin-types';

interface Props {
  overall: OverallStats;
  balances: BalanceTotals;
  couriers: CourierStat[];
  stores: StoreStat[];
}

// Panel va Mini App bo'ylab bitta formatlagich.
const uzs = (n: number | string) => formatMoneyWithCurrency(n);

// Custom Tooltip dizayni (dark mode mos)
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div style={{
        backgroundColor: '#1a1a1e',
        border: '1px solid #2e2e33',
        padding: '10px 14px',
        borderRadius: 6,
        color: '#e4e4e7',
        fontSize: 12,
        boxShadow: '0 4px 12px rgba(0,0,0,0.3)'
      }}>
        {label && <p style={{ margin: '0 0 6px 0', fontWeight: 600 }}>{label}</p>}
        {payload.map((entry: any, index: number) => (
          <p key={index} style={{ margin: 0, color: entry.color || entry.payload.color || '#818cf8' }}>
            {entry.name}: {typeof entry.value === 'number' ? formatMoney(entry.value) : entry.value}
          </p>
        ))}
      </div>
    );
  }
  return null;
};

export function StatsTab({ overall, balances, couriers, stores }: Props) {
  // 1. Buyurtmalar holati diagrammasi uchun ma'lumotlar
  const orderStatusData = [
    { name: 'Tugallangan', value: overall.completedOrders, color: '#34d399' },
    { name: 'Bekor qilingan', value: overall.cancelledOrders, color: '#f87171' },
  ].filter(d => d.value > 0);

  // 2. Balans taqsimoti diagrammasi
  const balanceData = [
    { name: "Do'konlar", value: Number(balances.totalStoreBalance) || 0, color: '#818cf8' },
    { name: 'Kuryerlar', value: Number(balances.totalCourierBalance) || 0, color: '#fbbf24' },
  ].filter(d => d.value > 0);

  // 3. Top do'konlar (maksimum 5 ta)
  const topStoresData = [...stores]
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 5)
    .map(s => ({
      name: s.name,
      sales: s.sales,
      color: '#818cf8'
    }));

  // 4. Top kuryerlar (maksimum 5 ta)
  const topCouriersData = [...couriers]
    .sort((a, b) => b.earnings - a.earnings)
    .slice(0, 5)
    .map(c => ({
      name: c.fullName,
      earnings: c.earnings,
      color: '#fbbf24'
    }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* ── 1. Metrikalar Kartalari ─────────────────────────────────── */}
      <div>
        <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Umumiy ko'rsatkichlar</h3>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} md={6}>
            <StatCard label="JAMI BUYURTMALAR" value={overall.totalOrders} />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <StatCard label="TUGALLANGANLAR" value={overall.completedOrders} color="#34d399" />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <StatCard label="BEKOR QILINGANLAR" value={overall.cancelledOrders} color="#f87171" />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <StatCard label="TUSHUM (REVENUE)" value={uzs(overall.revenue)} small />
          </Col>
          <Col xs={24} sm={12} md={12}>
            <StatCard label="TIZIM KOMISSIYASI (FEES)" value={uzs(overall.feesCollected)} color="#818cf8" small />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <StatCard label="DO'KONLAR JAMI BALANSI" value={uzs(balances.totalStoreBalance)} small />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <StatCard label="KURYERLAR JAMI BALANSI" value={uzs(balances.totalCourierBalance)} small />
          </Col>
        </Row>
      </div>

      {/* ── 2. Diagrammalar (Charts) qatori ──────────────────────────── */}
      <Row gutter={[16, 16]}>
        {/* Buyurtmalar holati (Pie Chart) */}
        <Col xs={24} md={12}>
          <Card title="Buyurtmalar holati ulushi" style={{ height: 320 }}>
            {orderStatusData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 220 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={orderStatusData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {orderStatusData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                    <Legend verticalAlign="bottom" height={36} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>

        {/* Balans taqsimoti (Pie Chart) */}
        <Col xs={24} md={12}>
          <Card title="Jami balans ulushi (Do'konlar vs Kuryerlar)" style={{ height: 320 }}>
            {balanceData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 220 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={balanceData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {balanceData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                    <Legend verticalAlign="bottom" height={36} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>

        {/* Eng kuchli do'konlar (Bar Chart) */}
        <Col xs={24} md={12}>
          <Card title="Eng kuchli do'konlar (Tushum bo'yicha)" style={{ height: 360 }}>
            {topStoresData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer>
                  <BarChart data={topStoresData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                    <XAxis dataKey="name" tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="sales" fill="#818cf8" radius={[4, 4, 0, 0]} name="Tushum (UZS)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>

        {/* Eng faol kuryerlar (Bar Chart) */}
        <Col xs={24} md={12}>
          <Card title="Eng ko'p daromad qilgan kuryerlar" style={{ height: 360 }}>
            {topCouriersData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer>
                  <BarChart data={topCouriersData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                    <XAxis dataKey="name" tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="earnings" fill="#fbbf24" radius={[4, 4, 0, 0]} name="Daromad (UZS)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>
      </Row>

      {/* ── 3. Batafsil Ishtirokchilar Ro'yxati (Kichik Kartalar) ────────── */}
      <div>
        <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>🛵 Kuryerlar batafsil</h3>
        <Row gutter={[16, 16]}>
          {couriers.length === 0 ? (
            <Col span={24}>
              <EmptyState>Mavjud emas</EmptyState>
            </Col>
          ) : (
            couriers.map((c) => (
              <Col xs={24} sm={12} md={8} key={c.id}>
                <ParticipantCard
                  name={c.fullName}
                  total={c.totalOrders}
                  completed={c.completedOrders}
                  moneyLabel="Daromad"
                  money={c.earnings}
                  balance={c.balance}
                />
              </Col>
            ))
          )}
        </Row>
      </div>

      <div>
        <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12, marginTop: 12 }}>🏪 Do'konlar batafsil</h3>
        <Row gutter={[16, 16]}>
          {stores.length === 0 ? (
            <Col span={24}>
              <EmptyState>Mavjud emas</EmptyState>
            </Col>
          ) : (
            stores.map((s) => (
              <Col xs={24} sm={12} md={8} key={s.id}>
                <ParticipantCard
                  name={s.name}
                  total={s.totalOrders}
                  completed={s.completedOrders}
                  moneyLabel="Tushum"
                  money={s.sales}
                  balance={s.balance}
                />
              </Col>
            ))
          )}
        </Row>
      </div>
    </div>
  );
}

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
    <Card size="small" styles={{ body: { padding: 12 } }} style={{ background: '#1a1a1e' }}>
      <h4 style={{ fontWeight: 600, fontSize: 13, margin: '0 0 8px 0', color: '#e4e4e7' }}>{name}</h4>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '6px 12px',
          fontSize: '12px',
          color: 'rgba(255,255,255,0.45)',
        }}
      >
        <div>Jami: <span style={{ color: '#e4e4e7' }}>{total}</span></div>
        <div>Tugallangan: <span style={{ color: '#34d399' }}>{completed}</span></div>
        <div>
          {moneyLabel}: <span style={{ color: '#e4e4e7' }}>{uzs(money)}</span>
        </div>
        <div>Balans: <span style={{ color: '#fbbf24' }}>{uzs(balance)}</span></div>
      </div>
    </Card>
  );
}
