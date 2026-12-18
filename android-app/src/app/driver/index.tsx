import { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ActivityIndicator,
  ScrollView, Pressable, RefreshControl
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';

type DriverDetails = {
  full_name?: string | null;
  phone?: string | null;
  company_name?: string | null;
  plate_number?: string | null;
  trailer_plate?: string | null;
  brand?: string | null;
  model?: string | null;
  capacity_tons?: number | null;
};

type DriverLoad = {
  id: string;
  load_number: string | null;
  pickup_address: string | null;
  delivery_address: string | null;
  cargo_type: string | null;
  cargo_description: string | null;
  tonnage: number | null;
  pickup_at: string | null;
  customs_location: string | null;
  status: string;
};

const statusNames: Record<string, string> = {
  assigned: 'Şoför ataması yapıldı',
  accepted: 'Yük kabul edildi',
  loading: 'Yükleme aşamasında',
  in_transit: 'Yolda',
  delivered: 'Teslim edildi',
  completed: 'Tamamlandı',
};

export default function DriverScreen() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loads, setLoads] = useState<DriverLoad[]>([]);
  const [driverDetails, setDriverDetails] = useState<DriverDetails | null>(null);
  const [error, setError] = useState('');

  const fetchLoads = useCallback(async () => {
    setError('');
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) {
        router.replace('/' as never);
        return;
      }

      const profile = await getUserProfile(user.id);
      if (profile.role !== 'driver') {
        await supabase.auth.signOut();
        router.replace('/' as never);
        return;
      }

      const { data: details, error: detailsError } = await supabase.rpc(
        'get_my_driver_details'
      );

      if (detailsError) throw detailsError;
      setDriverDetails(details as DriverDetails);

      const { data, error: loadError } = await supabase.rpc(
        'get_my_driver_loads'
      );

      if (loadError) throw loadError;
      setLoads((data ?? []) as DriverLoad[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yükler alınamadı.');
    } finally {
      setChecking(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    fetchLoads();
  }, [fetchLoads]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchLoads();
  };

  if (checking) {
    return <View style={s.center}><ActivityIndicator size="large" color="#D9A441" /></View>;
  }

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Text style={s.brand}>LUNARIS GROUP</Text>
        <Text style={s.heading}>ŞOFÖR PANELİ</Text>
        <Text style={s.subheading}>Seferlerin ve taşıma bilgileriniz</Text>
      </View>

      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#D9A441" />}
      >
        <View style={s.profileCard}>
          <Text style={s.profileTitle}>SÜRÜCÜ BİLGİLERİ</Text>
          <Text style={s.profileName}>{driverDetails?.full_name || 'Sürücü'}</Text>
          <Text style={s.profileCompany}>
            Firma: {driverDetails?.company_name || 'Firma bilgisi bulunamadı'}
          </Text>
          <Text style={s.profileDetail}>
            Telefon: {driverDetails?.phone || 'Henüz kayıtlı değil'}
          </Text>
          <View style={s.profileDivider} />
          <Text style={s.profileTitle}>ARAÇ BİLGİLERİ</Text>
          <Text style={s.profileDetail}>
            Plaka: {driverDetails?.plate_number || 'Henüz araç atanmadı'}
          </Text>
          {driverDetails?.trailer_plate ? (
            <Text style={s.profileDetail}>Dorse: {driverDetails.trailer_plate}</Text>
          ) : null}
          <Text style={s.profileDetail}>
            Araç: {[driverDetails?.brand, driverDetails?.model].filter(Boolean).join(' ') || 'Belirtilmedi'}
          </Text>
        </View>

        <View style={s.summary}>
          <Text style={s.summaryLabel}>ATANAN YÜKLER</Text>
          <Text style={s.summaryNumber}>{loads.length}</Text>
        </View>

        {error ? (
          <View style={s.errorBox}>
            <Text style={s.errorText}>Yükler alınırken hata oluştu: {error}</Text>
            <Pressable style={s.retryButton} onPress={onRefresh}>
              <Text style={s.retryText}>TEKRAR DENE</Text>
            </Pressable>
          </View>
        ) : loads.length === 0 ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>Henüz atanmış yük yok</Text>
            <Text style={s.emptyText}>Size bir taşıma görevi atandığında burada görünecek.</Text>
          </View>
        ) : (
          loads.map((load) => (
            <View key={load.id} style={s.card}>
              <View style={s.cardTop}>
                <Text style={s.loadNumber}>Yük: {load.load_number || 'Numara bekleniyor'}</Text>
                <Text style={s.status}>{statusNames[load.status] || load.status}</Text>
              </View>

              <Text style={s.fieldLabel}>YÜKLEME ADRESİ</Text>
              <Text style={s.fieldValue}>{load.pickup_address || 'Belirtilmedi'}</Text>

              <Text style={s.fieldLabel}>TESLİMAT ADRESİ</Text>
              <Text style={s.fieldValue}>{load.delivery_address || 'Belirtilmedi'}</Text>

              {load.customs_location ? <>
                <Text style={s.fieldLabel}>GÜMRÜK</Text>
                <Text style={s.fieldValue}>{load.customs_location}</Text>
              </> : null}

              <View style={s.details}>
                <Text style={s.detail}>Yük: {load.cargo_type || 'Belirtilmedi'}</Text>
                <Text style={s.detail}>Tonaj: {load.tonnage ?? 'Belirtilmedi'} ton</Text>
              </View>

              {load.cargo_description ? (
                <Text style={s.description}>{load.cargo_description}</Text>
              ) : null}

              {load.pickup_at ? (
                <Text style={s.date}>
                  Yükleme tarihi: {new Date(load.pickup_at).toLocaleString('tr-TR')}
                </Text>
              ) : null}
            </View>
          ))
        )}

        <Pressable style={s.refreshButton} onPress={onRefresh}>
          <Text style={s.refreshText}>YÜKLERİ YENİLE</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F6FA' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F6FA' },
  header: { backgroundColor: '#10243E', paddingTop: 58, paddingBottom: 24, paddingHorizontal: 22 },
  brand: { color: '#D9A441', fontSize: 23, fontWeight: '900', letterSpacing: 1 },
  heading: { color: '#FFFFFF', fontSize: 19, fontWeight: '800', marginTop: 14 },
  subheading: { color: '#C5CFDB', fontSize: 13, marginTop: 5 },
  content: { padding: 16, paddingBottom: 40 },
  profileCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: '#E3E8EF' },
  profileTitle: { color: '#9A6A12', fontSize: 11, fontWeight: '900', letterSpacing: 0.7, marginBottom: 8 },
  profileName: { color: '#10243E', fontSize: 19, fontWeight: '900', marginBottom: 5 },
  profileCompany: { color: '#24364B', fontSize: 14, fontWeight: '700', marginBottom: 5 },
  profileDetail: { color: '#68768A', fontSize: 13, marginTop: 5 },
  profileDivider: { height: 1, backgroundColor: '#E3E8EF', marginVertical: 14 },
  summary: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 18, marginBottom: 16 },
  summaryLabel: { color: '#68768A', fontSize: 12, fontWeight: '800' },
  summaryNumber: { color: '#10243E', fontSize: 30, fontWeight: '900', marginTop: 5 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 24, alignItems: 'center' },
  emptyTitle: { color: '#10243E', fontSize: 17, fontWeight: '800' },
  emptyText: { color: '#68768A', fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 17, marginBottom: 14, borderWidth: 1, borderColor: '#E3E8EF' },
  cardTop: { marginBottom: 16 },
  loadNumber: { color: '#10243E', fontSize: 17, fontWeight: '900' },
  status: { color: '#9A6A12', fontSize: 13, fontWeight: '800', marginTop: 7 },
  fieldLabel: { color: '#8995A5', fontSize: 10, fontWeight: '900', marginTop: 12 },
  fieldValue: { color: '#24364B', fontSize: 14, fontWeight: '600', marginTop: 4, lineHeight: 20 },
  details: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 16 },
  detail: { color: '#24364B', fontSize: 13, fontWeight: '700' },
  description: { color: '#68768A', fontSize: 13, marginTop: 12 },
  date: { color: '#68768A', fontSize: 12, marginTop: 14 },
  errorBox: { backgroundColor: '#FFF0F0', borderRadius: 12, padding: 16 },
  errorText: { color: '#A12B2B', fontSize: 13 },
  retryButton: { marginTop: 12, padding: 10, backgroundColor: '#10243E', borderRadius: 8, alignItems: 'center' },
  retryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  refreshButton: { backgroundColor: '#10243E', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 8 },
  refreshText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
});
