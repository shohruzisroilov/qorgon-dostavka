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
/* Recharts ranglarni SVG atributi sifatida oladi va ba'zi joylarda ular
   ustida hisob-kitob qiladi (masalan gradient to'xtashlari) — CSS
   o'zgaruvchisi bu yerda ishonchli emas, shuning uchun JS palitra. */
import { palette } from '@qorgon/design/palette';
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
        backgroundColor: palette.surface,
        border: `1px solid ${palette.border}`,
        padding: '10px 14px',
        borderRadius: 8,
        color: palette.ink,
        fontSize: 12,
        boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
      }}>
        {label && <p style={{ margin: '0 0 6px 0', fontWeight: 600 }}>{label}</p>}
        {payload.map((entry: any, index: number) => (
          <p key={index} style={{ margin: 0, color: entry.color || entry.payload.color || palette.goInk }}>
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
    { name: 'Tugallangan', value: overall.completedOrders, color: palette.done },
    { name: 'Bekor qilingan', value: overall.cancelledOrders, color: palette.stop },
  ].filter(d => d.value > 0);

  // 2. Balans taqsimoti diagrammasi
  const balanceData = [
    { name: "Do'konlar", value: Number(balances.totalStoreBalance) || 0, color: palette.brand },
    { name: 'Kuryerlar', value: Number(balances.totalCourierBalance) || 0, color: palette.wait },
  ].filter(d => d.value > 0);

  // 3. Top do'konlar (tushumi bo'yicha saralangan, max 5 ta)
  // Buyurtmalarga narx qo'yilmaydi (telefonda kelishiladi), shuning
  // uchun "tushum" har doim nol bo'lardi. Faoliyat o'lchovi sifatida
  // bajarilgan buyurtmalar soni olinadi.
  const topStoresData = [...stores]
    .filter(s => s.completedOrders > 0)
    .sort((a, b) => b.completedOrders - a.completedOrders)
    .slice(0, 5)
    .map(s => ({
      name: s.name,
      completedOrders: s.completedOrders,
      color: palette.brand
    }));

  // 4. Top kuryerlar (daromadi bo'yicha saralangan, max 5 ta)
  const topCouriersData = [...couriers]
    .filter(c => c.completedOrders > 0)
    .sort((a, b) => b.completedOrders - a.completedOrders)
    .slice(0, 5)
    .map(c => ({
      name: c.fullName,
      completedOrders: c.completedOrders,
      color: palette.wait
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
            <StatCard label="TUGALLANGANLAR" value={overall.completedOrders} color={palette.done} />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <StatCard label="BEKOR QILINGANLAR" value={overall.cancelledOrders} color={palette.stop} />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <StatCard label="TUSHUM (REVENUE)" value={uzs(overall.revenue)} small />
          </Col>
          {/*
            Ikkinchi qator — uchta TENG ustun (8+8+8), ilgari 12+6+6 edi.

            Eski nisbatda komissiya kartasi qo'shnilaridan ikki barobar
            keng edi, lekin ichida xuddi shuncha ma'lumot turardi: bitta
            yorliq va bitta son. Ya'ni kenglik ahamiyatni bildirmasdi,
            shunchaki qatorni notekis qilardi — yuqoridagi to'rtta teng
            karta bilan yonma-yon bu darrov ko'zga tashlanadi.
          */}
          <Col xs={24} sm={12} md={8}>
            <StatCard label="TIZIM KOMISSIYASI (FEES)" value={uzs(overall.feesCollected)} color={palette.brand} small />
          </Col>
          <Col xs={24} sm={12} md={8}>
            <StatCard label="DO'KONLAR JAMI BALANSI" value={uzs(balances.totalStoreBalance)} small />
          </Col>
          <Col xs={24} sm={12} md={8}>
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
                    <Legend verticalAlign="bottom" height={32} wrapperStyle={{ color: palette.inkMuted, fontSize: 12 }} />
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
                    <Legend verticalAlign="bottom" height={32} wrapperStyle={{ color: palette.inkMuted, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>

        {/* Eng kuchli do'konlar (Bar Chart) */}
        <Col xs={24} md={12}>
          <Card title="Eng faol do'konlar (buyurtmalar soni)" style={{ minHeight: 360 }}>
            {topStoresData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 260, minHeight: 260 }}>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={topStoresData} margin={{ top: 15, right: 15, left: 0, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={palette.border} vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: palette.inkMuted, fontSize: 11 }} axisLine={{ stroke: palette.border }} tickLine={false} />
                    <YAxis tick={{ fill: palette.inkMuted, fontSize: 11 }} axisLine={{ stroke: palette.border }} tickLine={false} tickFormatter={(v) => typeof v === 'number' ? (v >= 1000000 ? `${(v/1000000).toFixed(1)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}k` : `${v}`) : v} />
                    <Tooltip cursor={{ fill: 'rgba(30, 136, 229, 0.08)' }} content={<CustomTooltip />} />
                    <Bar dataKey="completedOrders" fill={palette.brand} radius={[6, 6, 0, 0]} name="Bajarilgan buyurtmalar" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>

        {/* Eng faol kuryerlar (Bar Chart) */}
        <Col xs={24} md={12}>
          <Card title="Eng faol kuryerlar (buyurtmalar soni)" style={{ minHeight: 360 }}>
            {topCouriersData.length === 0 ? (
              <EmptyState>Ma'lumotlar mavjud emas</EmptyState>
            ) : (
              <div style={{ width: '100%', height: 260, minHeight: 260 }}>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={topCouriersData} margin={{ top: 15, right: 15, left: 0, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={palette.border} vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: palette.inkMuted, fontSize: 11 }} axisLine={{ stroke: palette.border }} tickLine={false} />
                    <YAxis tick={{ fill: palette.inkMuted, fontSize: 11 }} axisLine={{ stroke: palette.border }} tickLine={false} tickFormatter={(v) => typeof v === 'number' ? (v >= 1000000 ? `${(v/1000000).toFixed(1)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}k` : `${v}`) : v} />
                    <Tooltip cursor={{ fill: 'rgba(245, 158, 11, 0.08)' }} content={<CustomTooltip />} />
                    <Bar dataKey="completedOrders" fill={palette.wait} radius={[6, 6, 0, 0]} name="Bajarilgan buyurtmalar" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>
      </Row>
    </div>
  );
}
