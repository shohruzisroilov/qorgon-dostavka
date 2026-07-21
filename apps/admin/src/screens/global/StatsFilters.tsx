import { Select } from 'antd';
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
}

/**
 * Statistika filtrlari (Ant Design Select bilan).
 */
export function StatsFilters(props: Props) {
  const small = { padding: '6px', fontSize: '12px' };
  const labelSmall = { fontSize: '10px', color: 'rgba(255,255,255,0.45)', display: 'block', marginBottom: 4 };

  return (
    <div className="card-glass" style={{ marginBottom: '20px', padding: '16px' }}>
      <h4 style={{ fontSize: '14px', marginBottom: '12px', color: 'var(--color-accent)', fontWeight: 600 }}>
        📊 Filtrlar
      </h4>

      {/* `datetime-local` input'i ~180px dan tor bo'lsa sana va vaqt
          qismlari kesiladi — shuning uchun minimal kenglik shu qiymatda,
          sig'masa maydonlar ustma-ust tushadi. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', marginBottom: '12px' }}>
        <div>
          <label className="input-label" style={labelSmall}>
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
          <label className="input-label" style={labelSmall}>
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
        <div>
          <label className="input-label" style={labelSmall}>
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

        <div>
          <label className="input-label" style={labelSmall}>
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
          <label className="input-label" style={labelSmall}>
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
