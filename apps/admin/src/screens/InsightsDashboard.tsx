import React from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Progress,
  Row,
  Skeleton,
  Statistic,
  Table,
  Tag,
  Tooltip as AntTooltip,
} from 'antd';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BellOff,
  CalendarRange,
  Clock,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { palette } from '@qorgon/design/palette';
import {
  describePeriod,
  formatMinutes,
  formatMoney,
  formatMoneyWithCurrency,
  orderStatusLabel,
  roleLabel,
  type ReportPeriod,
} from '@qorgon/shared';
import { buildStatsQuery, type StatsFilters } from '../useAdminData';
import { EmptyState } from './ui';

// ══════════════════════════════════════════════════════════════════════
//  Server javobining shakli
// ══════════════════════════════════════════════════════════════════════

interface DurationStat {
  medianMinutes: number | null;
  avgMinutes: number | null;
  sampleSize: number;
}

interface StoreReliabilityRow {
  id: string;
  name: string;
  totalOrders: number;
  completedOrders: number;
  unconfirmedOrders: number;
  failureRate: number;
  responseMinutes: DurationStat;
}

export interface InsightsData {
  period: ReportPeriod & { orderCount: number; truncated: boolean };
  timing: {
    storeResponse: DurationStat;
    pickup: DurationStat;
    delivery: DurationStat;
    total: DurationStat;
  };
  storeReliability: StoreReliabilityRow[];
  funnel: Array<{ status: string; count: number }>;
  losses: {
    courierNotFound: number;
    storeNeverConfirmed: number;
    cancelledBeforePickup: number;
    cancelledInTransit: number;
    cancelledTotal: number;
  };
  daily: Array<{ date: string; orders: number; completed: number; cancelled: number; revenue: number }>;
  money: {
    revenue: number;
    avgOrderValue: number | null;
    deliveryFees: number;
    completedOrders: number;
  };
  loyalty: {
    activeCustomers: number;
    repeatCustomers: number;
    repeatRate: number;
    ordersPerCustomer: number | null;
  };
  cancelReasons: Array<{ reason: string; count: number }>;
  categories: Array<{ category: string; orderCount: number }>;
  neighborhoods: Array<{ id: string; name: string; orderCount: number }>;
  lowBalances: {
    storeThreshold: number;
    courierThreshold: number;
    stores: Array<{ id: string; name: string; balance: number }>;
    couriers: Array<{ id: string; fullName: string; balance: number }>;
  };
  users: {
    total: number;
    blockedByAdmin: number;
    botBlocked: number;
    withTelegram: number;
    withApp: number;
    newInPeriod: number;
    byRole: Array<{ role: string; count: number }>;
  };
}

interface Props {
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  /** `StatsTab` va analitika bilan AYNAN bir xil qo'llangan filtrlar. */
  filters: StatsFilters;
}

const cardStyle = { borderRadius: 12 } as const;

/**
 * Bosqich vaqti kartasi.
 *
 * Asosiy raqam — MEDIANA, o'rtacha esa yonида kichik matnda.
 * Sabab: bitta uzoq buyurtma (do'kon tasdiqlashni unutib, ertasiga
 * bosgan) o'rtachani ikki barobar oshirib yuboradi va admin butun
 * mahalla sekin ishlayapti deb o'ylaydi.
 */
function TimingCard({
  label,
  hint,
  stat,
  color,
}: {
  label: string;
  hint: string;
  stat: DurationStat;
  color: string;
}) {
  return (
    <Card variant="borderless" style={{ background: 'var(--surface)', ...cardStyle }}>
      <AntTooltip title={hint}>
        <div style={{ fontSize: 13, color: 'var(--ink-muted)', fontWeight: 600, marginBottom: 4 }}>
          {label}
        </div>
      </AntTooltip>
      <div style={{ fontSize: 22, fontWeight: 700, color }}>{formatMinutes(stat.medianMinutes)}</div>
      <div style={{ fontSize: 12, opacity: 0.55, marginTop: 4 }}>
        {stat.sampleSize > 0 ? (
          <>
            o'rtacha {formatMinutes(stat.avgMinutes)} · {stat.sampleSize} ta buyurtma
          </>
        ) : (
          "Bu davrda o'lchash uchun ma'lumot yo'q"
        )}
      </div>
    </Card>
  );
}

export const InsightsDashboard: React.FC<Props> = ({ apiFetch, filters }) => {
  const query = useQuery({
    queryKey: ['admin', 'insights', filters],
    queryFn: async (): Promise<InsightsData> => {
      const qs = buildStatsQuery(filters);
      const res = await apiFetch(qs ? `/admin/insights?${qs}` : '/admin/insights');
      return res.data as InsightsData;
    },
  });

  if (query.isLoading) {
    return (
      <Card style={cardStyle}>
        <Skeleton active paragraph={{ rows: 10 }} />
      </Card>
    );
  }

  if (query.isError) {
    return (
      <Alert
        type="error"
        showIcon
        message="Tahlilni yuklab bo'lmadi"
        description={(query.error as Error)?.message ?? "Noma'lum xatolik"}
        action={
          <Button size="small" onClick={() => query.refetch()}>
            Qayta urinish
          </Button>
        }
        style={{ borderRadius: 10 }}
      />
    );
  }

  const data = query.data;
  if (!data) return null;

  const periodLabel = describePeriod(data.period);
  const { losses, money, loyalty, users } = data;

  /*
    Voronkada faqat MAVJUD bosqichlar chiziladi.

    Nol bo'lgan bosqichlar ham serverdan keladi (uzilish ko'rinsin
    uchun), lekin hammasi nol bo'lsa grafik bo'sh o'q bo'lib qolardi.
  */
  const funnelData = data.funnel.map((f) => ({
    ...f,
    label: orderStatusLabel(f.status),
  }));
  const hasFunnel = funnelData.some((f) => f.count > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* ── Sarlavha: davr va yangilash ──────────────────────────────── */}
      <Card style={cardStyle} styles={{ body: { padding: '14px 20px' } }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <CalendarRange size={16} strokeWidth={2} style={{ color: 'var(--brand)' }} />
            {periodLabel}
            <Tag color="blue" style={{ fontWeight: 600 }}>
              {data.period.orderCount} ta buyurtma
            </Tag>
          </span>
          <Button
            icon={<RefreshCw size={14} strokeWidth={2} />}
            loading={query.isFetching}
            onClick={() => query.refetch()}
          >
            Yangilash
          </Button>
        </div>
      </Card>

      {/*
        Chegaraga yetilganini JIMGINA o'tkazib yuborish mumkin emas:
        bunday holatda quyidagi barcha raqamlar to'liq emas.
      */}
      {data.period.truncated && (
        <Alert
          type="warning"
          showIcon
          message="Davr juda katta"
          description="Hisoblar eng so'nggi 20 000 ta buyurtma bo'yicha tuzildi, ya'ni raqamlar to'liq emas. Aniq natija uchun davrni qisqartiring."
          style={{ borderRadius: 10 }}
        />
      )}

      {/* ── 1. VAQT KO'RSATKICHLARI ──────────────────────────────────── */}
      <div>
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Clock size={16} strokeWidth={2} style={{ color: 'var(--brand)' }} />
          Bosqichlar vaqti (mediana)
        </h3>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} md={6}>
            <TimingCard
              label="Do'kon javobi"
              hint="Mijoz buyurtma bergandan do'kon tasdiqlagunicha"
              stat={data.timing.storeResponse}
              color={palette.brand}
            />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <TimingCard
              label="Do'kondan olish"
              hint="Do'kon tasdiqlagandan kuryer buyurtmani olgunicha"
              stat={data.timing.pickup}
              color={palette.wait}
            />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <TimingCard
              label="Yetkazish"
              hint="Kuryer do'kondan olgandan mijozga yetkazgunicha"
              stat={data.timing.delivery}
              color={palette.done}
            />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <TimingCard
              label="To'liq sikl"
              hint="Buyurtma berilgandan yakunlangunicha"
              stat={data.timing.total}
              color={palette.ink}
            />
          </Col>
        </Row>
      </div>

      {/* ── 2. YO'QOTISHLAR ──────────────────────────────────────────── */}
      <div>
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <TrendingDown size={16} strokeWidth={2} style={{ color: 'var(--stop)' }} />
          Yo'qotishlar — buyurtma qayerda uzilgan
        </h3>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={{ background: 'rgba(239, 68, 68, 0.07)', ...cardStyle }}>
              <AntTooltip title="Kuryer qidiruvi natijasiz tugagan buyurtmalar. Ko'p bo'lsa — mahallada kuryer yetishmayapti.">
                <Statistic
                  title={<span style={{ fontWeight: 600 }}>Kuryer topilmagan</span>}
                  value={losses.courierNotFound}
                  valueStyle={{ color: palette.stop, fontWeight: 700 }}
                />
              </AntTooltip>
            </Card>
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={{ background: 'rgba(251, 191, 36, 0.08)', ...cardStyle }}>
              <AntTooltip title="Do'kon umuman tasdiqlamay turib bekor bo'lgan buyurtmalar">
                <Statistic
                  title={<span style={{ fontWeight: 600 }}>Do'kon tasdiqlamagan</span>}
                  value={losses.storeNeverConfirmed}
                  valueStyle={{ color: palette.wait, fontWeight: 700 }}
                />
              </AntTooltip>
            </Card>
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={{ background: 'rgba(148, 163, 184, 0.1)', ...cardStyle }}>
              <AntTooltip title="Tasdiqlangan, lekin kuryer do'kondan olishidan oldin bekor bo'lgan">
                <Statistic
                  title={<span style={{ fontWeight: 600 }}>Olishdan oldin bekor</span>}
                  value={losses.cancelledBeforePickup}
                  valueStyle={{ fontWeight: 700 }}
                />
              </AntTooltip>
            </Card>
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={{ background: 'rgba(239, 68, 68, 0.12)', ...cardStyle }}>
              <AntTooltip title="Kuryer yo'lda ekanida bekor bo'lgan — eng qimmat yo'qotish">
                <Statistic
                  title={<span style={{ fontWeight: 600 }}>Yo'lda bekor</span>}
                  value={losses.cancelledInTransit}
                  valueStyle={{ color: palette.stop, fontWeight: 700 }}
                />
              </AntTooltip>
            </Card>
          </Col>
        </Row>
      </div>

      {/* ── 3. KUNLIK TREND ──────────────────────────────────────────── */}
      <Card
        title={<span style={{ fontSize: 16, fontWeight: 700 }}>Kunlik trend</span>}
        extra={<span style={{ fontSize: 12, opacity: 0.6 }}>{periodLabel}</span>}
        style={cardStyle}
      >
        {data.daily.length === 0 ? (
          <EmptyState>Bu davrda buyurtma yo'q</EmptyState>
        ) : (
          <div style={{ width: '100%', height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.daily}>
                <defs>
                  <linearGradient id="insightOrders" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={palette.brand} stopOpacity={0.7} />
                    <stop offset="95%" stopColor={palette.brand} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Area type="monotone" dataKey="orders" name="Jami" stroke={palette.brand} fill="url(#insightOrders)" />
                <Area type="monotone" dataKey="completed" name="Tugallangan" stroke={palette.done} fill="transparent" />
                <Area type="monotone" dataKey="cancelled" name="Bekor" stroke={palette.stop} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* ── 4. VORONKA ───────────────────────────────────────────────── */}
      <Card
        title={<span style={{ fontSize: 16, fontWeight: 700 }}>Buyurtmalar bosqichlar bo'yicha</span>}
        style={cardStyle}
      >
        {!hasFunnel ? (
          <EmptyState>Bu davrda buyurtma yo'q</EmptyState>
        ) : (
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelData} layout="vertical" margin={{ left: 40, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="label" width={150} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Buyurtmalar" fill={palette.brand} radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* ── 5. DO'KONLAR ISHONCHLILIGI ───────────────────────────────── */}
      <Card
        title={
          <span style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={16} strokeWidth={2} style={{ color: 'var(--wait)' }} />
            Do'konlar ishonchliligi
          </span>
        }
        extra={<span style={{ fontSize: 12, opacity: 0.6 }}>Eng muammolisi yuqorida</span>}
        style={cardStyle}
      >
        <Table
          dataSource={data.storeReliability}
          rowKey="id"
          size="small"
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: "Bu davrda buyurtma yo'q" }}
          columns={[
            {
              title: "Do'kon",
              dataIndex: 'name',
              key: 'name',
              sorter: (a, b) => a.name.localeCompare(b.name),
              render: (text) => <strong>{text}</strong>,
            },
            {
              title: 'Buyurtmalar',
              dataIndex: 'totalOrders',
              key: 'totalOrders',
              align: 'center',
              sorter: (a, b) => a.totalOrders - b.totalOrders,
            },
            {
              title: 'Javob vaqti',
              key: 'response',
              align: 'center',
              sorter: (a, b) =>
                (a.responseMinutes.medianMinutes ?? Infinity) -
                (b.responseMinutes.medianMinutes ?? Infinity),
              render: (_, row) => formatMinutes(row.responseMinutes.medianMinutes),
            },
            {
              title: 'Tasdiqlamagan',
              dataIndex: 'unconfirmedOrders',
              key: 'unconfirmedOrders',
              align: 'center',
              sorter: (a, b) => a.unconfirmedOrders - b.unconfirmedOrders,
            },
            {
              title: 'Yo\'qotish darajasi',
              dataIndex: 'failureRate',
              key: 'failureRate',
              align: 'right',
              defaultSortOrder: 'descend',
              sorter: (a, b) => a.failureRate - b.failureRate,
              render: (rate: number) => (
                <Tag color={rate >= 20 ? 'red' : rate >= 10 ? 'orange' : 'green'}>{rate}%</Tag>
              ),
            },
          ]}
        />
      </Card>

      {/* ── 6. BEKOR QILISH SABABLARI ────────────────────────────────── */}
      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card title={<span style={{ fontSize: 16, fontWeight: 700 }}>Bekor qilish sabablari</span>} style={cardStyle}>
            <Table
              dataSource={data.cancelReasons}
              rowKey="reason"
              size="small"
              pagination={false}
              locale={{ emptyText: "Bekor qilingan buyurtma yo'q" }}
              columns={[
                { title: 'Sabab', dataIndex: 'reason', key: 'reason' },
                {
                  title: 'Soni',
                  dataIndex: 'count',
                  key: 'count',
                  align: 'right',
                  render: (val) => <Tag color="red">{val} ta</Tag>,
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card title={<span style={{ fontSize: 16, fontWeight: 700 }}>Kategoriyalar kesimi</span>} style={cardStyle}>
            <Table
              dataSource={data.categories}
              rowKey="category"
              size="small"
              pagination={{ pageSize: 8, hideOnSinglePage: true }}
              locale={{ emptyText: "Ma'lumot yo'q" }}
              columns={[
                { title: 'Kategoriya', dataIndex: 'category', key: 'category' },
                {
                  title: 'Buyurtmalar',
                  dataIndex: 'orderCount',
                  key: 'orderCount',
                  align: 'right',
                  render: (val) => <Tag color="blue">{val} ta</Tag>,
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      {/* ── 7. PUL VA SADOQAT ────────────────────────────────────────── */}
      <div>
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Wallet size={16} strokeWidth={2} style={{ color: 'var(--brand)' }} />
          Pul va mijoz sadoqati
        </h3>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={cardStyle}>
              <Statistic
                title={<span style={{ fontWeight: 600 }}>O'rtacha chek</span>}
                value={money.avgOrderValue === null ? '—' : formatMoney(money.avgOrderValue)}
                suffix={money.avgOrderValue === null ? undefined : "so'm"}
                valueStyle={{ color: palette.brand, fontWeight: 700 }}
              />
            </Card>
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={cardStyle}>
              <Statistic
                title={<span style={{ fontWeight: 600 }}>Davr tushumi</span>}
                value={formatMoney(money.revenue)}
                suffix="so'm"
                valueStyle={{ fontWeight: 700 }}
              />
            </Card>
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={cardStyle}>
              <AntTooltip title="Davrda kamida bitta buyurtmani yakunlagan mijozlardan qaytganlari">
                <Statistic
                  title={<span style={{ fontWeight: 600 }}>Qaytgan mijozlar</span>}
                  value={loyalty.repeatRate}
                  suffix="%"
                  valueStyle={{ color: palette.done, fontWeight: 700 }}
                />
              </AntTooltip>
              <div style={{ fontSize: 12, opacity: 0.55, marginTop: 4 }}>
                {loyalty.repeatCustomers} / {loyalty.activeCustomers} ta mijoz
              </div>
            </Card>
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={cardStyle}>
              <Statistic
                title={<span style={{ fontWeight: 600 }}>Mijozga buyurtma</span>}
                value={loyalty.ordersPerCustomer ?? '—'}
                valueStyle={{ fontWeight: 700 }}
              />
            </Card>
          </Col>
        </Row>
      </div>

      {/* ── 8. PAST BALANSLAR — RO'YXAT ──────────────────────────────── */}
      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card
            title={<span style={{ fontSize: 16, fontWeight: 700 }}>Past balansli do'konlar</span>}
            extra={
              <span style={{ fontSize: 12, opacity: 0.6 }}>
                {formatMoneyWithCurrency(data.lowBalances.storeThreshold)}dan past
              </span>
            }
            style={cardStyle}
          >
            <Table
              dataSource={data.lowBalances.stores}
              rowKey="id"
              size="small"
              pagination={{ pageSize: 5, hideOnSinglePage: true }}
              locale={{ emptyText: 'Hammasi joyida' }}
              columns={[
                { title: "Do'kon", dataIndex: 'name', key: 'name', render: (t) => <strong>{t}</strong> },
                {
                  title: 'Balans',
                  dataIndex: 'balance',
                  key: 'balance',
                  align: 'right',
                  render: (val: number) => (
                    <span style={{ color: val <= 0 ? palette.stop : palette.wait, fontWeight: 600 }}>
                      {formatMoneyWithCurrency(val)}
                    </span>
                  ),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card
            title={<span style={{ fontSize: 16, fontWeight: 700 }}>Past balansli kuryerlar</span>}
            extra={
              <span style={{ fontSize: 12, opacity: 0.6 }}>
                {formatMoneyWithCurrency(data.lowBalances.courierThreshold)}dan past
              </span>
            }
            style={cardStyle}
          >
            <Table
              dataSource={data.lowBalances.couriers}
              rowKey="id"
              size="small"
              pagination={{ pageSize: 5, hideOnSinglePage: true }}
              locale={{ emptyText: 'Hammasi joyida' }}
              columns={[
                { title: 'Kuryer', dataIndex: 'fullName', key: 'fullName', render: (t) => <strong>{t}</strong> },
                {
                  title: 'Balans',
                  dataIndex: 'balance',
                  key: 'balance',
                  align: 'right',
                  render: (val: number) => (
                    <span style={{ color: val <= 0 ? palette.stop : palette.wait, fontWeight: 600 }}>
                      {formatMoneyWithCurrency(val)}
                    </span>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      {/* ── 9. FOYDALANUVCHILAR ──────────────────────────────────────── */}
      <div>
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Users size={16} strokeWidth={2} style={{ color: 'var(--brand)' }} />
          Foydalanuvchilar
        </h3>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={cardStyle}>
              <Statistic
                title={<span style={{ fontWeight: 600 }}>Jami odam</span>}
                value={users.total}
                valueStyle={{ fontWeight: 700 }}
              />
              {users.newInPeriod > 0 && (
                <div style={{ fontSize: 12, color: palette.done, marginTop: 4 }}>
                  +{users.newInPeriod} ta davr ichida
                </div>
              )}
            </Card>
          </Col>

          <Col xs={24} sm={12} md={6}>
            {/*
              Eng muhim va eng ko'rinmas raqam.

              Botni bloklagan odamga ommaviy xabar YETIB BORMAYDI.
              Bu ilgari hech qayerda ko'rsatilmasdi, ya'ni "3000
              kishiga yubordim" degan hisobot yolg'on bo'lishi
              mumkin edi.
            */}
            <Card variant="borderless" style={{ background: 'rgba(239, 68, 68, 0.07)', ...cardStyle }}>
              <AntTooltip title="Telegram botni bloklagan yoki chatni o'chirgan foydalanuvchilar. Ularga ommaviy xabar yetib bormaydi.">
                <Statistic
                  title={
                    <span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <BellOff size={14} strokeWidth={2} />
                      Botni bloklaganlar
                    </span>
                  }
                  value={users.botBlocked}
                  valueStyle={{ color: palette.stop, fontWeight: 700 }}
                />
              </AntTooltip>
              {users.withTelegram > 0 && (
                <div style={{ marginTop: 8 }}>
                  <Progress
                    percent={Math.round((users.botBlocked / users.withTelegram) * 100)}
                    size="small"
                    strokeColor={palette.stop}
                    format={(p) => `${p}%`}
                  />
                  <div style={{ fontSize: 12, opacity: 0.55 }}>
                    Telegramli {users.withTelegram} ta hisobdan
                  </div>
                </div>
              )}
            </Card>
          </Col>

          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={{ background: 'rgba(251, 191, 36, 0.08)', ...cardStyle }}>
              <AntTooltip title="Administrator tomonidan bloklangan hisoblar">
                <Statistic
                  title={<span style={{ fontWeight: 600 }}>Admin bloklagan</span>}
                  value={users.blockedByAdmin}
                  valueStyle={{ color: palette.wait, fontWeight: 700 }}
                />
              </AntTooltip>
            </Card>
          </Col>

          <Col xs={24} sm={12} md={6}>
            <Card variant="borderless" style={cardStyle}>
              <AntTooltip title="Mobil ilova o'rnatgan va push xabar oladigan foydalanuvchilar">
                <Statistic
                  title={
                    <span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <UserCheck size={14} strokeWidth={2} />
                      Ilova o'rnatganlar
                    </span>
                  }
                  value={users.withApp}
                  valueStyle={{ color: palette.done, fontWeight: 700 }}
                />
              </AntTooltip>
            </Card>
          </Col>
        </Row>

        <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
          <Col xs={24} md={12}>
            <Card title={<span style={{ fontSize: 16, fontWeight: 700 }}>Rollar bo'yicha</span>} style={cardStyle}>
              <Table
                dataSource={users.byRole}
                rowKey="role"
                size="small"
                pagination={false}
                locale={{ emptyText: "Ma'lumot yo'q" }}
                columns={[
                  {
                    title: 'Rol',
                    dataIndex: 'role',
                    key: 'role',
                    render: (role: string) => roleLabel(role),
                  },
                  {
                    title: 'Soni',
                    dataIndex: 'count',
                    key: 'count',
                    align: 'right',
                    render: (val) => <Tag color="purple">{val} ta</Tag>,
                  },
                ]}
              />
            </Card>
          </Col>

          {/* Mahallalar kesimi faqat global adminda ma'noli — super
              admin bitta mahallada ishlaydi, taqqoslash uchun
              ikkinchisi yo'q (server bo'sh ro'yxat qaytaradi). */}
          {data.neighborhoods.length > 0 && (
            <Col xs={24} md={12}>
              <Card title={<span style={{ fontSize: 16, fontWeight: 700 }}>Mahallalar kesimi</span>} style={cardStyle}>
                <Table
                  dataSource={data.neighborhoods}
                  rowKey="id"
                  size="small"
                  pagination={{ pageSize: 8, hideOnSinglePage: true }}
                  columns={[
                    { title: 'Mahalla', dataIndex: 'name', key: 'name', render: (t) => <strong>{t}</strong> },
                    {
                      title: 'Buyurtmalar',
                      dataIndex: 'orderCount',
                      key: 'orderCount',
                      align: 'right',
                      sorter: (a, b) => a.orderCount - b.orderCount,
                      defaultSortOrder: 'descend',
                      render: (val) => <Tag color="blue">{val} ta</Tag>,
                    },
                  ]}
                />
              </Card>
            </Col>
          )}
        </Row>
      </div>
    </div>
  );
};
