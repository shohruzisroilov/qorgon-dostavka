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
  Legend,
  CartesianGrid,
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
        backgroundColor: '#12141a',
        border: '1px solid #222634',
        padding: '10px 14px',
        borderRadius: 8,
        color: '#f8fafc',
        fontSize: 12,
        boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
      }}>
        {label && <p style={{ margin: '0 0 6px 0', fontWeight: 600 }}>{label}</p>}
        {payload.map((entry: any, index: number) => (
          <p key={index} style={{ margin: 0, color: entry.color || entry.payload.color || '#38bdf8' }}>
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
    { name: "Do'konlar", value: Number(balances.totalStoreBalance) || 0, color: '#38bdf8' },
    { name: 'Kuryerlar', value: Number(balances.totalCourierBalance) || 0, color: '#f59e0b' },
  ].filter(d => d.value > 0);

  // 3. Top do'konlar (tushumi bo'yicha saralangan, max 5 ta)
  const topStoresData = [...stores]
    .filter(s => s.sales > 0)
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 5)
    .map(s => ({
      name: s.name,
      sales: s.sales,
      color: '#38bdf8'
    }));

  // 4. Top kuryerlar (daromadi bo'yicha saralangan, max 5 ta)
  const topCouriersData = [...couriers]
    .filter(c => c.earnings > 0)
    .sort((a, b) => b.earnings - a.earnings)
    .slice(0, 5)
    .map(c => ({
      name: c.fullName,
      earnings: c.earnings,
      color: '#f59e0b'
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
            <StatCard label="TIZIM KOMISSIYASI (FEES)" value={uzs(overall.feesCollected)} color="#38bdf8" small />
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
          <Card title="Buyurtmalar holati ulushi" style={{ minHeight: 320 }}>
            {orderStatusData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                <ResponsiveContainer width="100%" height={230}>
                  <PieChart>
                    <Pie
                      data={orderStatusData}
                      cx="50%"
                      cy="45%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {orderStatusData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                    <Legend verticalAlign="bottom" height={32} wrapperStyle={{ color: '#94a3b8', fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>

        {/* Balans taqsimoti (Pie Chart) */}
        <Col xs={24} md={12}>
          <Card title="Jami balans ulushi (Do'konlar vs Kuryerlar)" style={{ minHeight: 320 }}>
            {balanceData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 230, minHeight: 230 }}>
                <ResponsiveContainer width="100%" height={230}>
                  <PieChart>
                    <Pie
                      data={balanceData}
                      cx="50%"
                      cy="45%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {balanceData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                    <Legend verticalAlign="bottom" height={32} wrapperStyle={{ color: '#94a3b8', fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>

        {/* Eng kuchli do'konlar (Bar Chart) */}
        <Col xs={24} md={12}>
          <Card title="Eng kuchli do'konlar (Tushum bo'yicha)" style={{ minHeight: 360 }}>
            {topStoresData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 260, minHeight: 260 }}>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={topStoresData} margin={{ top: 15, right: 15, left: 0, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#222634" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={{ stroke: '#222634' }} tickLine={false} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={{ stroke: '#222634' }} tickLine={false} tickFormatter={(v) => typeof v === 'number' ? (v >= 1000000 ? `${(v/1000000).toFixed(1)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}k` : `${v}`) : v} />
                    <Tooltip cursor={{ fill: 'rgba(56, 189, 248, 0.08)' }} content={<CustomTooltip />} />
                    <Bar dataKey="sales" fill="#38bdf8" radius={[6, 6, 0, 0]} name="Tushum (UZS)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>

        {/* Eng faol kuryerlar (Bar Chart) */}
        <Col xs={24} md={12}>
          <Card title="Eng ko'p daromad qilgan kuryerlar" style={{ minHeight: 360 }}>
            {topCouriersData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 260, minHeight: 260 }}>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={topCouriersData} margin={{ top: 15, right: 15, left: 0, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#222634" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={{ stroke: '#222634' }} tickLine={false} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={{ stroke: '#222634' }} tickLine={false} tickFormatter={(v) => typeof v === 'number' ? (v >= 1000000 ? `${(v/1000000).toFixed(1)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}k` : `${v}`) : v} />
                    <Tooltip cursor={{ fill: 'rgba(245, 158, 11, 0.08)' }} content={<CustomTooltip />} />
                    <Bar dataKey="earnings" fill="#f59e0b" radius={[6, 6, 0, 0]} name="Daromad (UZS)" />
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
    <Card size="small" styles={{ body: { padding: 12 } }} style={{ background: '#12141a', border: '1px solid #222634' }}>
      <h4 style={{ fontWeight: 600, fontSize: 13, margin: '0 0 8px 0', color: '#f8fafc' }}>{name}</h4>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '6px 12px',
          fontSize: '12px',
          color: '#94a3b8',
        }}
      >
        <div>Jami: <span style={{ color: '#f8fafc' }}>{total}</span></div>
        <div>Tugallangan: <span style={{ color: '#34d399' }}>{completed}</span></div>
        <div>
          {moneyLabel}: <span style={{ color: '#f8fafc' }}>{uzs(money)}</span>
        </div>
        <div>Balans: <span style={{ color: '#38bdf8' }}>{uzs(balance)}</span></div>
      </div>
    </Card>
  );
}
