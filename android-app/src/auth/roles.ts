export type AppRole = 'admin' | 'staff' | 'carrier' | 'driver';

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Yönetici',
  staff: 'Yetkili Personel',
  carrier: 'Taşıyıcı Firma',
  driver: 'Şoför',
};

export function isAppRole(role: string): role is AppRole {
  return ['admin', 'staff', 'carrier', 'driver'].includes(role);
}
