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
 * Statistika filtrlari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Filtr avtomatik qo'llanmaydi
 *
 *  Har bir o'zgarishda so'rov yuborilsa, sana kiritayotgan admin
 *  "2026-0..." holatida ham so'rov jo'natardi. `/admin/stats` esa
 *  butun tizim bo'yicha agregatsiya — qimmat so'rov. Shuning uchun
 *  aniq "Filtrni qo'llash" tugmasi bor.
 *
 *  Do'kon va kuryer ro'yxatlari statistikaning O'ZIDAN olinadi
 *  (`stores` / `couriers`), alohida so'rov emas.
 * ══════════════════════════════════════════════════════════════════════
 */
export function StatsFilters(props: Props) {
  const small = { padding: '6px', fontSize: '12px' };
  const labelSmall = { fontSize: '10px' };

  return (
    <div className="card-glass" style={{ marginBottom: '20px' }}>
      <h4 style={{ fontSize: '14px', marginBottom: '12px', color: 'var(--color-accent)' }}>
        📊 Filtrlar
      </h4>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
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

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '16px' }}>
        <div>
          <label className="input-label" style={labelSmall}>
            Mahalla bo'yicha
          </label>
          <select
            className="input-glass"
            style={small}
            value={props.neighborhoodId}
            onChange={(e) => props.setNeighborhoodId(e.target.value)}
          >
            <option value="">Barcha mahallalar</option>
            {props.neighborhoods.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="input-label" style={labelSmall}>
            Do'kon bo'yicha
          </label>
          <select
            className="input-glass"
            style={small}
            value={props.storeId}
            onChange={(e) => props.setStoreId(e.target.value)}
          >
            <option value="">Barcha do'konlar</option>
            {props.stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div style={{ gridColumn: 'span 2' }}>
          <label className="input-label" style={labelSmall}>
            Kuryer bo'yicha
          </label>
          <select
            className="input-glass"
            style={small}
            value={props.courierId}
            onChange={(e) => props.setCourierId(e.target.value)}
          >
            <option value="">Barcha kuryerlar</option>
            {props.couriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button className="btn-primary btn-small" onClick={props.onApply} disabled={props.loading}>
        Filtrni qo'llash
      </button>
    </div>
  );
}
