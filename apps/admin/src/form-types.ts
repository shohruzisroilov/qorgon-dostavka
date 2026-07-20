/**
 * Admin panel formalarining shakllari.
 *
 * Komponent va hook o'rtasida bo'lishiladi. Hook ichida qolsa,
 * komponent hook'ni faqat tip uchun import qilishga majbur bo'lardi.
 */

export type AdminTabType =
  | 'dashboard'
  | 'stores'
  | 'couriers'
  | 'orders'
  | 'users'
  | 'settings';

export interface StoreForm {
  name: string;
  category: string;
  address: string;
  phoneNumber: string;
  neighborhoodId: string;
}

export interface CourierForm {
  fullName: string;
  vehicleType: string;
  phoneNumber: string;
  neighborhoodId: string;
}

export interface BalanceForm {
  amount: string;
  type: string;
  direction: string;
  note: string;
}

export interface NeighborhoodForm {
  name: string;
  region: string;
  centerLat: string;
  centerLng: string;
  radiusMeters: number;
}

export interface SuperAdminForm {
  userId: string;
  neighborhoodId: string;
}
