import { Select } from 'antd';
import { SlidersHorizontal } from 'lucide-react';
import type { CourierStat, Neighborhood, StoreStat } from '../admin-types';

interface Props {
  startDate: string;
  setStartDate: (v: string) => void;
  endDate: string;
  setEndDate: (v: string) => void;
  neighborhoodId: string;
  setNeighborhoodId: (v: string) => void;
  storeId: string;
  setStoreId: (v: string) => void;
  courierId: string;
  setCourierId: (v: string) => void;
  neighborhoods: Neighborhood[];
  stores: StoreStat[];
  couriers: CourierStat[];
  loading: boolean;
  onApply: () => void;
  /**
   * SUPER_ADMIN paneli uchun.
   *
   * U server tomonda o'z mahallasiga qulflangan, ya'ni bu tanlov unga
   * hech narsani o'zgartirmasdi — faqat "boshqa mahallani ham
   * ko'rsam bo'ladi" degan yolg'on umid berardi.
   */
  hideNeighborhood?: boolean;
}

/**
 * Statistika filtrlari (Ant Design Select bilan).
 */
export function StatsFilters(props: Props) {
  const small = { padding: '6px', fontSize: '12px' };
  /* 10px + rgba(255,255,255,0.45) edi: juda kichik va kontrasti past. */
  const labelSmall = { fontSize: '12px', color: 'var(--ink-muted)', display: 'block', marginBottom: 4 };

  return (
    /* `card-glass` klassi hech qanday CSS da mavjud emas edi — panel
       mo'ljallangan karta ko'rinishisiz chizilardi. Endi uslub
       tokenlardan keladi. */
    <div
      style={{
        marginBottom: '20px',
        padding: '16px',
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-sm)',
      }}
    >
      {/* `--color-accent` ham mavjud emas edi, ya'ni sarlavha rangsiz
          qolardi. */}
      <h4
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontFamily: 'var(--font-display)',
          fontSize: '14px',
          marginBottom: '12px',
          color: 'var(--ink)',
          fontWeight: 600,
        }}
      >
        <SlidersHorizontal size={16} strokeWidth={2} aria-hidden style={{ color: 'var(--brand)' }} />
        Filtrlar
      </h4>

      {/* `datetime-local` input'i ~180px dan tor bo'lsa sana va vaqt
          qismlari kesiladi — shuning uchun minimal kenglik shu qiymatda,
          sig'masa maydonlar ustma-ust tushadi. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', marginBottom: '12px' }}>
        <div>
          <label style={labelSmall}>
            Boshlanish sanasi
          </label>
          <input
            type="datetime-local"
            className="input-glass"
            style={small}
            value={props.startDate}
            onChange={(e) => props.setStartDate(e.target.value)}
          />
        </div>
        <div>
          <label style={labelSmall}>
            Tugash sanasi
          </label>
          <input
            type="datetime-local"
            className="input-glass"
            style={small}
            value={props.endDate}
            onChange={(e) => props.setEndDate(e.target.value)}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', marginBottom: '16px' }}>
        {!props.hideNeighborhood && (
          <div>
            <label style={labelSmall}>
              Mahalla bo'yicha
            </label>
            <Select
              allowClear
              placeholder="Barcha mahallalar"
              value={props.neighborhoodId || undefined}
              onChange={(v) => props.setNeighborhoodId(v || '')}
              style={{ width: '100%' }}
              options={props.neighborhoods.map((n) => ({
                value: n.id,
                label: n.name,
              }))}
            />
          </div>
        )}

        <div>
          <label style={labelSmall}>
            Do'kon bo'yicha
          </label>
          <Select
            allowClear
            placeholder="Barcha do'konlar"
            value={props.storeId || undefined}
            onChange={(v) => props.setStoreId(v || '')}
            style={{ width: '100%' }}
            options={props.stores.map((s) => ({
              value: s.id,
              label: s.name,
            }))}
          />
        </div>

        <div style={{ gridColumn: 'span 2' }}>
          <label style={labelSmall}>
            Kuryer bo'yicha
          </label>
          <Select
            allowClear
            placeholder="Barcha kuryerlar"
            value={props.courierId || undefined}
            onChange={(v) => props.setCourierId(v || '')}
            style={{ width: '100%' }}
            options={props.couriers.map((c) => ({
              value: c.id,
              label: c.fullName,
            }))}
          />
        </div>
      </div>

      <button className="btn-primary btn-small" onClick={props.onApply} disabled={props.loading}>
        Filtrni qo'llash
      </button>
    </div>
  );
}
