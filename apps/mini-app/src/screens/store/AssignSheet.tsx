import { Badge, EmptyState, Sheet } from '@qorgon/design';
import type { OrderView } from '../shared';

export function AssignSheet({
  order,
  couriers,
  loading,
  onClose,
  onSubmit,
}: {
  order: OrderView | null;
  couriers: Array<{ id: string; fullName: string; isOnline: boolean }>;
  loading: boolean;
  onClose: () => void;
  onSubmit: (courierId: string) => void;
}) {
  // Onlayn kuryerlar tepada: oflayn kuryerga biriktirish deyarli har
  // doim kutish va keyin qayta biriktirishga olib keladi.
  const sorted = [...couriers].sort((a, b) => Number(b.isOnline) - Number(a.isOnline));

  return (
    <Sheet
      open={!!order}
      title="Kuryer tanlang"
      description={order ? `Buyurtma #${order.orderCode}` : undefined}
      onClose={onClose}
    >
      {sorted.length === 0 ? (
        <EmptyState
          title="Mahallada kuryer yo'q"
          description="Kuryer qo'shilgandan keyin biriktirish mumkin bo'ladi."
        />
      ) : (
        <div className="qd-stack">
          {sorted.map((courier) => (
            <button
              key={courier.id}
              type="button"
              className="qd-card qd-card--interactive"
              disabled={loading}
              onClick={() => onSubmit(courier.id)}
            >
              <div className="qd-spread">
                <span style={{ fontWeight: 600 }}>{courier.fullName}</span>
                <Badge tone={courier.isOnline ? 'done' : 'idle'} dot>
                  {courier.isOnline ? 'Onlayn' : 'Oflayn'}
                </Badge>
              </div>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
