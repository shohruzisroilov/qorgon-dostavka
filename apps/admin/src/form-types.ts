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
  /** Bo'sh satr — alohida tarif yo'q, mahalla komissiyasi ishlaydi. */
  commissionAmount: string;
}

export interface CourierForm {
  fullName: string;
  vehicleType: string;
  phoneNumber: string;
  neighborhoodId: string;
}

export interface BalanceForm {
  amount: string;
  direction: string;
  note: string;
}

export interface NeighborhoodForm {
  name: string;
  region: string;
}

export interface SuperAdminForm {
  firstName: string;
  lastName: string;
  username: string;
  password?: string;
  neighborhoodId: string;
}
