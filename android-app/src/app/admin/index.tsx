import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ActivityIndicator, ScrollView,
  Pressable, Alert, RefreshControl
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';

type Application = {
  id: string;
  company_name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  application_status: string;
  admin_note: string | null;
  created_at: string;
  vehicles_data: any;
};

const menu = [
  'Genel Bakış',
  'Taşımalar',
  'Taşıyıcı Firmalar',
  'Taşıyıcı Başvuruları',
  'Sürücüler',
  'Araçlar',
  'Belgeler',
  'Ödemeler',
  'Ayarlar',
];

export default function AdminScreen() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [activePage, setActivePage] = useState('Genel Bakış');
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;

    const verify = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();

        if (!user) {
          router.replace('/' as never);
          return;
        }

        const profile = await getUserProfile(user.id);

        if (profile.role !== 'admin') {
          await supabase.auth.signOut();
          router.replace('/' as never);
          return;
        }
      } catch {
        await supabase.auth.signOut();
        router.replace('/' as never);
      } finally {
        if (active) setChecking(false);
      }
    };

    verify();
    return () => { active = false; };
  }, []);

  async function loadApplications() {
    setLoading(true);
    setError('');

    const { data, error: fetchError } = await supabase
      .from('carrier_applications')
      .select('id, company_name, contact_name, contact_email, contact_phone, application_status, admin_note, created_at, vehicles_data')
      .order('created_at', { ascending: false });

    if (fetchError) {
      setError('Başvurular yüklenemedi: ' + fetchError.message);
    } else {
      setApplications((data || []) as Application[]);
    }

    setLoading(false);
  }

  useEffect(() => {
    if (activePage === 'Taşıyıcı Başvuruları') {
      loadApplications();
    }
  }, [activePage]);

  async function reviewApplication(id: string, decision: 'approved' | 'rejected') {
    setError('');
    setNotice('');

    const { error: rpcError } = await supabase.rpc('review_carrier_application', {
      p_application_id: id,
      p_decision: decision,
      p_admin_note: null,
    });

    if (rpcError) {
      setError('İşlem başarısız: ' + rpcError.message);
      return;
    }

    setApplications(previous => previous.map(item =>
      item.id === id
        ? { ...item, application_status: decision }
        : item
    ));

    setNotice(decision === 'approved'
      ? 'Taşıyıcı firma başvurusu onaylandı.'
      : 'Taşıyıcı firma başvurusu reddedildi.');
  }

  function confirmReview(item: Application, decision: 'approved' | 'rejected') {
    const action = decision === 'approved' ? 'onaylamak' : 'reddetmek';

    Alert.alert(
      'Başvuru işlemi',
      `${item.company_name} başvurusunu ${action} istediğinize emin misiniz?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: decision === 'approved' ? 'Onayla' : 'Reddet',
          style: decision === 'rejected' ? 'destructive' : 'default',
          onPress: () => { void reviewApplication(item.id, decision); },
        },
      ]
    );
  }

  if (checking) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color="#D9A441" />
      </View>
    );
  }

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Text style={s.brand}>LUNARIS GROUP</Text>
        <Text style={s.headerTitle}>YÖNETİCİ PANELİ</Text>
        <Text style={s.headerSub}>ELS LOGISTICS OPERASYON YÖNETİMİ</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.menu}
        contentContainerStyle={s.menuContent}
      >
        {menu.map(item => (
          <Pressable
            key={item}
            onPress={() => {
              setActivePage(item);
              setError('');
              setNotice('');
            }}
            style={[s.menuItem, activePage === item && s.menuActive]}
          >
            <Text style={[s.menuText, activePage === item && s.menuTextActive]}>
              {item}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView
        style={s.content}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadApplications}
            tintColor="#D9A441"
          />
        }
      >
        <Text style={s.pageTitle}>{activePage}</Text>

        {activePage === 'Genel Bakış' && (
          <View style={s.card}>
            <Text style={s.cardTitle}>Hoş geldiniz</Text>
            <Text style={s.description}>
              Lunaris Group yönetim sistemine giriş yaptınız.
              Operasyonları yukarıdaki menüden yönetebilirsiniz.
            </Text>
            <Pressable
              style={s.primaryButton}
              onPress={() => setActivePage('Taşıyıcı Başvuruları')}
            >
              <Text style={s.buttonText}>Taşıyıcı başvurularını görüntüle</Text>
            </Pressable>
          </View>
        )}

        {activePage === 'Taşıyıcı Başvuruları' && (
          <>
            <View style={s.summary}>
              <Text style={s.summaryNumber}>
                {applications.filter(a => a.application_status === 'pending').length}
              </Text>
              <Text style={s.summaryLabel}>Bekleyen başvuru</Text>
            </View>

            {!!error && <Text style={s.error}>{error}</Text>}
            {!!notice && <Text style={s.notice}>{notice}</Text>}

            {loading && applications.length === 0 ? (
              <ActivityIndicator size="large" color="#D9A441" />
            ) : applications.length === 0 ? (
              <View style={s.card}>
                <Text style={s.description}>Henüz taşıyıcı firma başvurusu bulunmuyor.</Text>
              </View>
            ) : (
              applications.map(item => (
                <View key={item.id} style={s.card}>
                  <Text style={s.cardTitle}>{item.company_name}</Text>
                  <Text style={s.detail}>Yetkili: {item.contact_name}</Text>
                  <Text style={s.detail}>E-posta: {item.contact_email}</Text>
                  <Text style={s.detail}>Telefon: {item.contact_phone}</Text>
                  <Text style={s.detail}>
                    Tarih: {new Date(item.created_at).toLocaleDateString('tr-TR')}
                  </Text>
                  <Text style={s.status}>
                    Durum: {item.application_status === 'pending'
                      ? 'Beklemede'
                      : item.application_status === 'approved'
                        ? 'Onaylandı'
                        : 'Reddedildi'}
                  </Text>

                  {Array.isArray(item.vehicles_data) &&
                    item.vehicles_data.map((vehicle: any, index: number) => (
                      <Text key={index} style={s.detail}>
                        Araç {index + 1}: {vehicle.plate || vehicle.license_plate || 'Plaka bilgisi yok'}
                      </Text>
                    ))}

                  {item.application_status === 'pending' && (
                    <View style={s.actions}>
                      <Pressable
                        style={s.approveButton}
                        onPress={() => confirmReview(item, 'approved')}
                      >
                        <Text style={s.buttonText}>Onayla</Text>
                      </Pressable>
                      <Pressable
                        style={s.rejectButton}
                        onPress={() => confirmReview(item, 'rejected')}
                      >
                        <Text style={s.buttonText}>Reddet</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              ))
            )}
          </>
        )}

        {activePage !== 'Genel Bakış' &&
          activePage !== 'Taşıyıcı Başvuruları' && (
            <View style={s.card}>
              <Text style={s.cardTitle}>{activePage}</Text>
              <Text style={s.description}>
                Bu modül henüz geliştirme aşamasında. Diğer modüller sırayla
                Supabase veritabanına bağlanacak.
              </Text>
            </View>
          )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F6FA' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F3F6FA' },
  header: { backgroundColor: '#10243E', paddingTop: 55, paddingBottom: 22, paddingHorizontal: 20 },
  brand: { color: '#FFFFFF', fontSize: 23, fontWeight: '900' },
  headerTitle: { color: '#D9A441', fontSize: 15, fontWeight: '800', marginTop: 8 },
  headerSub: { color: '#B9C5D4', fontSize: 11, marginTop: 5 },
  menu: { maxHeight: 58, backgroundColor: '#FFFFFF' },
  menuContent: { paddingHorizontal: 10, alignItems: 'center' },
  menuItem: { paddingHorizontal: 14, paddingVertical: 12, marginHorizontal: 3, borderRadius: 8 },
  menuActive: { backgroundColor: '#10243E' },
  menuText: { color: '#526176', fontSize: 12, fontWeight: '700' },
  menuTextActive: { color: '#FFFFFF' },
  content: { flex: 1, padding: 16 },
  pageTitle: { color: '#10243E', fontSize: 22, fontWeight: '900', marginBottom: 16 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 13, padding: 17, marginBottom: 14, elevation: 2 },
  cardTitle: { color: '#10243E', fontSize: 17, fontWeight: '800', marginBottom: 12 },
  description: { color: '#68768A', fontSize: 14, lineHeight: 21 },
  detail: { color: '#526176', fontSize: 13, marginBottom: 7 },
  status: { color: '#B17D20', fontSize: 13, fontWeight: '800', marginTop: 5, marginBottom: 10 },
  summary: { backgroundColor: '#FFFFFF', padding: 18, borderRadius: 12, marginBottom: 15 },
  summaryNumber: { color: '#10243E', fontSize: 30, fontWeight: '900' },
  summaryLabel: { color: '#68768A', fontSize: 13, marginTop: 3 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  primaryButton: { backgroundColor: '#10243E', padding: 14, borderRadius: 9, marginTop: 18 },
  approveButton: { flex: 1, backgroundColor: '#18794E', padding: 13, borderRadius: 8, alignItems: 'center' },
  rejectButton: { flex: 1, backgroundColor: '#B42318', padding: 13, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#FFFFFF', fontWeight: '800', textAlign: 'center', fontSize: 13 },
  error: { color: '#B42318', marginBottom: 12 },
  notice: { color: '#18794E', marginBottom: 12, fontWeight: '700' },
});
