import type { RoleName } from './enums';

export const InviteCodeType = {
  STORE_OWNER: 'STORE_OWNER',
  COURIER: 'COURIER',
} as const;

export type InviteCodeType = (typeof InviteCodeType)[keyof typeof InviteCodeType];

export const InviteCodeStatus = {
  PENDING: 'PENDING',
  USED: 'USED',
  EXPIRED: 'EXPIRED',
  REVOKED: 'REVOKED',
} as const;

export type InviteCodeStatus = (typeof InviteCodeStatus)[keyof typeof InviteCodeStatus];

export interface InviteCodeDto {
  id: string;
  code: string;
  type: InviteCodeType;
  status: InviteCodeStatus;
  storeId: string | null;
  storeName: string | null;
  courierId: string | null;
  courierName: string | null;
  neighborhoodId: string;
  neighborhoodName: string;
  expiresAt: string | null;
  usedAt: string | null;
  usedByUserId: string | null;
  usedByName: string | null;
  createdByAdminId: string;
  createdAt: string;
}

/** Kod yaratilganda BIR MARTA qaytariladigan javob. */
export interface CreatedInviteCodeDto extends InviteCodeDto {
  /**
   * Foydalanuvchiga yuboriladigan deep-link.
   * Mini App uni `start_param` orqali o'qiydi va kodni avtomatik to'ldiradi.
   */
  deepLink: string;
}

export interface RedeemedInviteDto {
  userRoleId: string;
  role: RoleName;
  neighborhoodId: string;
  neighborhoodName: string;
  storeId: string | null;
  storeName: string | null;
  courierId: string | null;
  courierName: string | null;
}
