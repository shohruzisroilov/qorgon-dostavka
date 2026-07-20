interface Props {
  neighborhoodName: string | null | undefined;
  storeCount: number;
  courierCount: number;
  orderCount: number;
}

/**
 * SUPER_ADMIN bosh sahifasi — mahalla va uchta asosiy son.
 *
 * Sonlar ro'yxatlarning uzunligidan olinadi, alohida so'rov emas:
 * ro'yxatlar baribir yuklangan, ikkinchi so'rov ortiqcha bo'lardi.
 */
export function DashboardTab({ neighborhoodName, storeCount, courierCount, orderCount }: Props) {
  return (
    <div>
      <div className="card-glass" style={{ borderLeft: '4px solid var(--color-primary-light)' }}>
        <span className="badge badge-info" style={{ marginBottom: '6px' }}>
          Super Admin
        </span>
        <h2 style={{ fontSize: '20px', fontWeight: '800' }}>
          Mahalla: {neighborhoodName || 'Biriktirilgan mahalla'}
        </h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginTop: '4px' }}>
          Faqat o'z mahallangizdagi do'konlar, kuryerlar va buyurtmalarni boshqarasiz.
        </p>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '12px',
          marginTop: '16px',
        }}
      >
        <Tile label="DO'KONLAR" value={storeCount} />
        <Tile label="KURYERLAR" value={courierCount} />
        <Tile label="UMUMIY BUYURTMALAR" value={orderCount} span2 />
      </div>
    </div>
  );
}

function Tile({ label, value, span2 = false }: { label: string; value: number; span2?: boolean }) {
  return (
    <div
      className="card-glass"
      style={{ margin: 0, textAlign: 'center', gridColumn: span2 ? 'span 2' : undefined }}
    >
      <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{label}</p>
      <h3 style={{ fontSize: '28px', fontWeight: '800', marginTop: '4px' }}>{value}</h3>
    </div>
  );
}
