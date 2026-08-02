import React, { useMemo, useState } from 'react';
import { Card, Table, Tag, Alert, Row, Col, Statistic, Button, Input, Skeleton, Tooltip as AntTooltip } from 'antd';
import { useQuery } from '@tanstack/react-query';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  Activity,
  Bike,
  CalendarRange,
  Download,
  RefreshCw,
  TrendingUp,
  TriangleAlert,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { palette } from '@qorgon/design/palette';
import {
  csvPhoneCell,
  describePeriod,
  formatDateTime,
  formatMoneyWithCurrency,
  formatPhone,
  matchesSearch,
  toCsv,
  type ReportPeriod,
} from '@qorgon/shared';
import { buildStatsQuery, type StatsFilters } from '../useAdminData';
import { downloadCsv } from './analytics-utils';

const IconSend = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
);

const IconAlert = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
);

const IconCheck = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
);

export interface AnalyticsCustomer {
  id: string;
  fullName: string;
  phoneNumber: string | null;
  telegramUsername: string | null;
  orderCount: number;
  totalSpent: number;
}

export interface AnalyticsData {
  /** `orderCount` — davrdagi JAMI buyurtma (top ro'yxatlar faqat bajarilganlarni sanaydi). */
  period?: ReportPeriod & { orderCount: number };
  hourlyOrders: Array<{ hour: string; count: number }>;
  topStores: Array<{ id: string; name: string; orderCount: number; revenue: number }>;
  topCouriers: Array<{ id: string; fullName: string; deliveredCount: number }>;
  topCustomers?: AnalyticsCustomer[];
  risks: {
    delayedOrdersCount: number;
    lowBalanceStoresCount: number;
    lowBalanceCouriersCount: number;
  };
  controlRoom: {
    openStoresCount: number;
    onlineCouriersCount: number;
    activeDeliveriesCount: number;
  };
}

interface AnalyticsDashboardProps {
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  /**
   * `StatsTab` bilan BIR XIL qo'llangan filtrlar.
   *
   * Ilgari bu blok filtrni umuman olmasdi va har doim butun tarixni
   * ko'rsatardi — sahifaning tepasi tanlangan davrga, pasti esa
   * hamma vaqtga tegishli bo'lib qolardi.
   */
  filters: StatsFilters;
  onOpenBroadcast: () => void;
}

/** "Bu raqam hozirgi holat" yorlig'i — davr bo'yicha bloklardan ajratish uchun. */
function LiveBadge() {
  return (
    <Tag color="green" style={{ marginInlineStart: 8, fontWeight: 600 }}>
      Jonli
    </Tag>
  );
}

/** "Bu raqam tanlangan davrga tegishli" yorlig'i. */
function PeriodBadge({ label }: { label: string }) {
  return (
    <AntTooltip title="Filtrlarda tanlangan davr">
      <Tag
        icon={<CalendarRange size={12} strokeWidth={2} style={{ verticalAlign: '-2px', marginRight: 4 }} />}
        color="blue"
        style={{ marginInlineStart: 8, fontWeight: 600 }}
      >
        {label}
      </Tag>
    </AntTooltip>
  );
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  apiFetch,
  filters,
  onOpenBroadcast,
}) => {
  const [customerSearch, setCustomerSearch] = useState('');

  /*
    react-query — qo'lda yozilgan `useState` + `useEffect` o'rniga.

    Foyda faqat qisqalikda emas: `dataUpdatedAt` "oxirgi yangilangan"
    vaqtini bepul beradi, `isFetching` esa qayta yuklashni BIRINCHI
    yuklashdan ajratadi. Shu tufayli yangilash paytida ekran bo'shab
    qolmaydi — eski raqamlar turadi, ustida esa spinner aylanadi.
  */
  const query = useQuery({
    queryKey: ['admin', 'analytics', filters],
    queryFn: async (): Promise<AnalyticsData> => {
      const qs = buildStatsQuery(filters);
      const res = await apiFetch(qs ? `/admin/analytics?${qs}` : '/admin/analytics');
      return res.data as AnalyticsData;
    },
  });

  const data = query.data;
  const periodLabel = describePeriod(data?.period);

  /** Qidiruv jadval ichida — serverga qayta so'rov yubormaydi. */
  const visibleCustomers = useMemo(() => {
    const list = data?.topCustomers ?? [];
    if (!customerSearch.trim()) return list;

    return list.filter((c) =>
      matchesSearch([c.fullName, c.phoneNumber, c.telegramUsername], customerSearch),
    );
  }, [data?.topCustomers, customerSearch]);

  const exportCustomers = () => {
    const csv = toCsv(
      ['#', 'Mijoz', 'Telegram', 'Telefon', 'Buyurtmalar', 'Jami harid'],
      visibleCustomers.map((c, index) => [
        index + 1,
        c.fullName,
        c.telegramUsername ? `@${c.telegramUsername}` : '',
        csvPhoneCell(c.phoneNumber),
        c.orderCount,
        c.totalSpent,
      ]),
    );

    downloadCsv(`mijozlar-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  if (query.isLoading) {
    return (
      <Card style={{ borderRadius: 12 }}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </Card>
    );
  }

  if (query.isError) {
    return (
      <Alert
        type="error"
        showIcon
        message="Analitikani yuklab bo'lmadi"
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

  if (!data) return null;

  const hasRisks =
    data.risks.delayedOrdersCount > 0 ||
    data.risks.lowBalanceStoresCount > 0 ||
    data.risks.lowBalanceCouriersCount > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* ── 1. JONLI BOSHQARUV — HOZIRGI HOLAT ───────────────────────── */}
      <Card
        title={
          <span style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Activity size={18} strokeWidth={2} aria-hidden style={{ color: 'var(--brand)' }} />
            Mahalla Jonli Boshqaruv
            <LiveBadge />
          </span>
        }
        extra={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {/*
              Oxirgi yangilangan vaqt — "Jonli" so'zi bilan yonma-yon
              turishi shart. Aks holda admin ochiq turgan sahifadagi
              yarim soatlik raqamni hozirgi holat deb o'qiydi.
            */}
            <span style={{ fontSize: 12, opacity: 0.6 }}>
              Yangilangan: {formatDateTime(new Date(query.dataUpdatedAt))}
            </span>
            <Button
              icon={<RefreshCw size={14} strokeWidth={2} />}
              loading={query.isFetching}
              onClick={() => query.refetch()}
            >
              Yangilash
            </Button>
            <Button
              type="primary"
              icon={<IconSend />}
              onClick={onOpenBroadcast}
              style={{ background: 'var(--brand-gradient)' }}
            >
              Ommaviy Xabar
            </Button>
          </div>
        }
        style={{ borderRadius: 12, boxShadow: '0 4px 16px rgba(0,0,0,0.06)' }}
      >
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={8}>
            <Card variant="borderless" style={{ background: 'rgba(30, 136, 229, 0.06)', borderRadius: 10 }}>
              <Statistic
                title={<span style={{ fontWeight: 600 }}>Ochiq Do'konlar</span>}
                value={data.controlRoom.openStoresCount}
                valueStyle={{ color: palette.brand, fontWeight: 700 }}
              />
            </Card>
          </Col>
          <Col xs={24} sm={8}>
            <Card variant="borderless" style={{ background: 'rgba(16, 185, 129, 0.06)', borderRadius: 10 }}>
              <Statistic
                title={<span style={{ fontWeight: 600 }}>Onlayn Kuryerlar</span>}
                value={data.controlRoom.onlineCouriersCount}
                valueStyle={{ color: palette.done, fontWeight: 700 }}
              />
            </Card>
          </Col>
          <Col xs={24} sm={8}>
            <Card variant="borderless" style={{ background: 'rgba(251, 191, 36, 0.08)', borderRadius: 10 }}>
              <Statistic
                title={<span style={{ fontWeight: 600 }}>Faol Yetkazib Berishlar</span>}
                value={data.controlRoom.activeDeliveriesCount}
                valueStyle={{ color: palette.wait, fontWeight: 700 }}
              />
            </Card>
          </Col>
        </Row>
      </Card>

      {/* ── 2. XAVF-XATARLAR (HOZIRGI HOLAT) ─────────────────────────── */}
      {hasRisks ? (
        <Alert
          message={<span style={{ fontWeight: 700, fontSize: 16 }}>Diqqat! Tezkor Xavf-Xatarlar Aniqlandi</span>}
          description={
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {data.risks.delayedOrdersCount > 0 && (
                <div>
                  <TriangleAlert size={15} strokeWidth={2} aria-hidden style={{ verticalAlign: '-2px', marginRight: 6 }} />
                  <strong>{data.risks.delayedOrdersCount} ta buyurtma</strong> 10 daqiqadan ko'proq javobsiz turibdi! Do'konlar bilan bog'laning.
                </div>
              )}
              {data.risks.lowBalanceStoresCount > 0 && (
                <div>
                  <Wallet size={15} strokeWidth={2} aria-hidden style={{ verticalAlign: '-2px', marginRight: 6 }} />
                  <strong>{data.risks.lowBalanceStoresCount} ta do'kon</strong> balansi {formatMoneyWithCurrency(20000)}dan past (tez orada bloklanishi mumkin).
                </div>
              )}
              {data.risks.lowBalanceCouriersCount > 0 && (
                <div>
                  <Bike size={15} strokeWidth={2} aria-hidden style={{ verticalAlign: '-2px', marginRight: 6 }} />
                  <strong>{data.risks.lowBalanceCouriersCount} ta kuryer</strong> balansi {formatMoneyWithCurrency(5000)}dan past.
                </div>
              )}
            </div>
          }
          type="warning"
          showIcon
          icon={<IconAlert />}
          style={{ borderRadius: 10, padding: 16 }}
        />
      ) : (
        <Alert
          message="Barcha tizimlar barqaror. Hech qanday kechikish yoki xavfli balanslar yo'q."
          type="success"
          showIcon
          icon={<IconCheck />}
          style={{ borderRadius: 10 }}
        />
      )}

      {/* ── 3. PIK SOATLAR (DAVR BO'YICHA) ───────────────────────────── */}
      <Card
        title={
          <span style={{ fontSize: 17, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <TrendingUp size={17} strokeWidth={2} aria-hidden style={{ color: 'var(--brand)' }} />
            Pik soatlar (O'zbekiston vaqti)
            <PeriodBadge label={periodLabel} />
          </span>
        }
        extra={
          <span style={{ fontSize: 12, opacity: 0.6 }}>
            Davrdagi jami: {data.period?.orderCount ?? 0} ta buyurtma
          </span>
        }
        style={{ borderRadius: 12 }}
      >
        {/*
          Bu VAQT O'QI EMAS, sutka profili: tanlangan davrdagi barcha
          buyurtmalar tushgan soati bo'yicha yig'iladi. Shuning uchun
          00:00 dan 23:00 gacha tartib to'g'ri.
        */}
        <div style={{ width: '100%', height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.hourlyOrders}>
              <defs>
                <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={palette.brand} stopOpacity={0.8} />
                  <stop offset="95%" stopColor={palette.brand} stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
              <XAxis dataKey="hour" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Area type="monotone" dataKey="count" name="Buyurtmalar soni" stroke={palette.brand} fillOpacity={1} fill="url(#colorCount)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* ── 4. TOP PESHQADAMLAR (DAVR BO'YICHA) ─────────────────────── */}
      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card
            title={
              <span style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Trophy size={16} strokeWidth={2} aria-hidden style={{ color: 'var(--wait)' }} />
                Top 5 do'kon
                <PeriodBadge label={periodLabel} />
              </span>
            }
            style={{ borderRadius: 12 }}
          >
            <Table
              dataSource={data.topStores}
              rowKey="id"
              pagination={false}
              size="small"
              locale={{ emptyText: 'Bu davrda bajarilgan buyurtma yo\'q' }}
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
                  dataIndex: 'orderCount',
                  key: 'orderCount',
                  align: 'center',
                  defaultSortOrder: 'descend',
                  sorter: (a, b) => a.orderCount - b.orderCount,
                  render: (val) => <Tag color="blue">{val} ta</Tag>,
                },
                {
                  title: 'Savdo hajmi',
                  dataIndex: 'revenue',
                  key: 'revenue',
                  align: 'right',
                  sorter: (a, b) => a.revenue - b.revenue,
                  render: (val) => formatMoneyWithCurrency(val),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card
            title={
              <span style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Trophy size={16} strokeWidth={2} aria-hidden style={{ color: 'var(--wait)' }} />
                Top 5 kuryer
                <PeriodBadge label={periodLabel} />
              </span>
            }
            style={{ borderRadius: 12 }}
          >
            <Table
              dataSource={data.topCouriers}
              rowKey="id"
              pagination={false}
              size="small"
              locale={{ emptyText: 'Bu davrda topshirilgan buyurtma yo\'q' }}
              columns={[
                {
                  title: 'Kuryer',
                  dataIndex: 'fullName',
                  key: 'fullName',
                  sorter: (a, b) => a.fullName.localeCompare(b.fullName),
                  render: (text) => <strong>{text}</strong>,
                },
                {
                  title: 'Topshirilgan',
                  dataIndex: 'deliveredCount',
                  key: 'deliveredCount',
                  align: 'right',
                  defaultSortOrder: 'descend',
                  sorter: (a, b) => a.deliveredCount - b.deliveredCount,
                  render: (val) => <Tag color="green">{val} ta buyurtma</Tag>,
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      {/* ── 5. ENG FAOL MIJOZLAR (DAVR BO'YICHA) ─────────────────────── */}
      {data.topCustomers && data.topCustomers.length > 0 && (
        <Card
          title={
            <span style={{ fontSize: 17, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Users size={18} strokeWidth={2} aria-hidden style={{ color: 'var(--brand)' }} />
              Top 50 eng faol mijoz
              <PeriodBadge label={periodLabel} />
            </span>
          }
          extra={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Input.Search
                allowClear
                placeholder="Ism, telefon yoki @username"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                style={{ width: 240 }}
              />
              <Button
                icon={<Download size={14} strokeWidth={2} />}
                onClick={exportCustomers}
                disabled={visibleCustomers.length === 0}
              >
                CSV
              </Button>
            </div>
          }
          style={{ borderRadius: 12 }}
        >
          <Table
            dataSource={visibleCustomers}
            rowKey="id"
            pagination={{
              pageSize: 10,
              showSizeChanger: true,
              pageSizeOptions: ['10', '25', '50'],
              showTotal: (total) => `${total} ta mijoz`,
            }}
            size="middle"
            locale={{ emptyText: 'Qidiruv bo\'yicha mijoz topilmadi' }}
            columns={[
              {
                title: '#',
                key: 'index',
                width: 60,
                render: (_, __, index) => <span style={{ opacity: 0.6, fontWeight: 600 }}>#{index + 1}</span>,
              },
              {
                title: 'Mijoz',
                dataIndex: 'fullName',
                key: 'fullName',
                sorter: (a, b) => a.fullName.localeCompare(b.fullName),
                render: (text, item) => (
                  <div>
                    <strong>{text}</strong>
                    {item.telegramUsername && (
                      <div style={{ fontSize: 12, opacity: 0.6 }}>@{item.telegramUsername}</div>
                    )}
                  </div>
                ),
              },
              {
                title: 'Telefon',
                dataIndex: 'phoneNumber',
                key: 'phoneNumber',
                render: (val) =>
                  val ? (
                    <a href={`tel:${val}`} style={{ fontSize: 13 }}>
                      {formatPhone(val)}
                    </a>
                  ) : (
                    <span style={{ opacity: 0.4 }}>—</span>
                  ),
              },
              {
                title: 'Buyurtmalar soni',
                dataIndex: 'orderCount',
                key: 'orderCount',
                align: 'center',
                defaultSortOrder: 'descend',
                sorter: (a, b) => a.orderCount - b.orderCount,
                render: (val) => <Tag color="purple">{val} ta buyurtma</Tag>,
              },
              {
                title: 'Jami harid summasi',
                dataIndex: 'totalSpent',
                key: 'totalSpent',
                align: 'right',
                sorter: (a, b) => a.totalSpent - b.totalSpent,
                render: (val) => (
                  <strong style={{ color: 'var(--brand)' }}>{formatMoneyWithCurrency(val)}</strong>
                ),
              },
            ]}
          />
        </Card>
      )}
    </div>
  );
};
