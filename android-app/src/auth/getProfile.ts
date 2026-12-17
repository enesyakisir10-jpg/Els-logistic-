import { supabase } from '../lib/supabase';
import { AppRole, isAppRole } from './roles';

export async function getUserProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role, active, company_id')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error('Kullanıcı profili bulunamadı.');
  if (data.active !== true) throw new Error('Hesabınız pasif durumda.');
  if (!isAppRole(data.role)) throw new Error('Kullanıcı rolü tanınmıyor.');

  return data as {
    id: string;
    full_name: string | null;
    role: AppRole;
    active: boolean;
    company_id: string | null;
  };
}
