import React, { useEffect, useState } from 'react';
import { App, Card, Table, Tag, Alert, Row, Col, Statistic, Button, Spin } from 'antd';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Activity, Bike, TrendingUp, TriangleAlert, Trophy, Users, Wallet } from 'lucide-react';
import { palette } from '@qorgon/design/palette';
import { formatPhone } from '@qorgon/shared';

const IconSend = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
);

const IconAlert = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
);

const IconCheck = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
);

export interface AnalyticsData {
  hourlyOrders: Array<{ hour: string; count: number }>;
  topStores: Array<{ id: string; name: string; orderCount: number; revenue: number }>;
  topCouriers: Array<{ id: string; fullName: string; deliveredCount: number }>;
  topCustomers?: Array<{
    id: string;
    fullName: string;
    phoneNumber: string | null;
    telegramUsername: string | null;
    orderCount: number;
    totalSpent: number;
  }>;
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
  onOpenBroadcast: () => void;
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  apiFetch,
  onOpenBroadcast,
}) => {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  // Kontekst versiyasi — xato toast'i qorong'u mavzuda chiqsin (App.tsx izohi).
  const { message } = App.useApp();

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/admin/analytics');
      if (res?.data) {
        setData(res.data);
      }
    } catch (err: any) {
      message.error(err.message || 'Analitika yuklashda xatolik');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 0' }}>
        <Spin size="large" tip="Analitika va Control Room ma'lumotlari yuklanmoqda..." />
      </div>
    );
  }

  if (!data) return null;

  const hasRisks =
    data.risks.delayedOrdersCount > 0 ||
    data.risks.lowBalanceStoresCount > 0 ||
    data.risks.lowBalanceCouriersCount > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* ── 1. CONTROL ROOM MODE WIDGET ──────────────────────────────── */}
      <Card
        title={
          <span style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={18} strokeWidth={2} aria-hidden style={{ color: 'var(--brand)' }} />
            Mahalla Jonli Boshqaruv
          </span>
        }
        extra={
          <Button
            type="primary"
            icon={<IconSend />}
            onClick={onOpenBroadcast}
            style={{ background: 'var(--brand-gradient)' }}
          >
            Ommaviy Xabar Yuborish (Broadcast)
          </Button>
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

      {/* ── 2. RISK & ALERTS DASHBOARD ───────────────────────────────── */}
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
                  <strong>{data.risks.lowBalanceStoresCount} ta do'kon</strong> balansi 20,000 so'mdan past (tez orada bloklanishi mumkin).
                </div>
              )}
              {data.risks.lowBalanceCouriersCount > 0 && (
                <div>
                  <Bike size={15} strokeWidth={2} aria-hidden style={{ verticalAlign: '-2px', marginRight: 6 }} />
                  <strong>{data.risks.lowBalanceCouriersCount} ta kuryer</strong> balansi 5,000 so'mdan past.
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

      {/* ── 3. 24 SOATGA VAQTI BUYURTMA GRAFIGI (PIK VAQTLAR) ───────────── */}
      <Card
        title={
          <span style={{ fontSize: 17, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <TrendingUp size={17} strokeWidth={2} aria-hidden style={{ color: 'var(--brand)' }} />
            24 soatlik savdo piklari (O'zbekiston vaqti)
          </span>
        }
        style={{ borderRadius: 12 }}
      >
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

      {/* ── 4. TOP PESHQADAMLAR LEADERBOARDS ───────────────────────────── */}
      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card
            title={
              <span style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Trophy size={16} strokeWidth={2} aria-hidden style={{ color: 'var(--wait)' }} />
                Top 5 do'kon (bajarilgan buyurtmalar)
              </span>
            }
            style={{ borderRadius: 12 }}
          >
            <Table
              dataSource={data.topStores}
              rowKey="id"
              pagination={false}
              size="small"
              columns={[
                {
                  title: "Do'kon",
                  dataIndex: 'name',
                  key: 'name',
                  render: (text) => <strong>{text}</strong>,
                },
                {
                  title: 'Buyurtmalar',
                  dataIndex: 'orderCount',
                  key: 'orderCount',
                  align: 'center',
                  render: (val) => <Tag color="blue">{val} ta</Tag>,
                },
                {
                  title: 'Savdo hajmi',
                  dataIndex: 'revenue',
                  key: 'revenue',
                  align: 'right',
                  render: (val) => `${val.toLocaleString()} so'm`,
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card
            title={
              <span style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Trophy size={16} strokeWidth={2} aria-hidden style={{ color: 'var(--wait)' }} />
                Top 5 kuryer (topshirilgan buyurtmalar)
              </span>
            }
            style={{ borderRadius: 12 }}
          >
            <Table
              dataSource={data.topCouriers}
              rowKey="id"
              pagination={false}
              size="small"
              columns={[
                {
                  title: 'Kuryer',
                  dataIndex: 'fullName',
                  key: 'fullName',
                  render: (text) => <strong>{text}</strong>,
                },
                {
                  title: 'Topshirilgan',
                  dataIndex: 'deliveredCount',
                  key: 'deliveredCount',
                  align: 'right',
                  render: (val) => <Tag color="green">{val} ta buyurtma</Tag>,
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      {/* ── 5. TOP 50 ENG FAOL MIJOZLAR ──────────────────────────────────── */}
      {data.topCustomers && data.topCustomers.length > 0 && (
        <Card
          title={
            <span style={{ fontSize: 17, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={18} strokeWidth={2} aria-hidden style={{ color: 'var(--brand)' }} />
              Top 50 Eng Faol Mijozlar (Bajarilgan buyurtmalar soni bo'yicha)
            </span>
          }
          style={{ borderRadius: 12 }}
        >
          <Table
            dataSource={data.topCustomers}
            rowKey="id"
            pagination={{ pageSize: 10, showSizeChanger: true, pageSizeOptions: ['10', '25', '50'] }}
            size="middle"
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
                render: (val) => <Tag color="purple">{val} ta buyurtma</Tag>,
              },
              {
                title: 'Jami harid summasi',
                dataIndex: 'totalSpent',
                key: 'totalSpent',
                align: 'right',
                render: (val) => <strong style={{ color: 'var(--brand)' }}>{val.toLocaleString()} so'm</strong>,
              },
            ]}
          />
        </Card>
      )}
    </div>
  );
};
