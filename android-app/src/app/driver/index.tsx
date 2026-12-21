import { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ActivityIndicator, Modal,
  ScrollView, Pressable, RefreshControl, TextInput, Alert
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { LOCATION_TASK_NAME } from '../../lib/locationTracking';
import { File } from 'expo-file-system';
import * as Clipboard from 'expo-clipboard';

type DriverDetails = {
  driver_id?: string | null;
  full_name?: string | null;
  phone?: string | null;
  company_name?: string | null;
  plate_number?: string | null;
  trailer_plate?: string | null;
  brand?: string | null;
  model?: string | null;
  capacity_tons?: number | null;
};

type DriverVehicleLoyalty = {
  vehicle_id: string;
  plate_number: string;
  completed_load_count: number;
  progress_count: number;
  is_eligible: boolean;
};

type LoadEvidence = {
  id: string;
  load_id: string;
  stage: string;
  evidence_type: string;
  file_path: string;
  review_status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  invoice_amount: number | null;
  invoice_currency: string | null;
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
  delivery_at: string | null;
  customs_location: string | null;
  pickup_customs_location: string | null;
  delivery_customs_location: string | null;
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

function formatTurkishDateTime(value: string | null): string {
  if (!value) return 'Belirtilmedi';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Istanbul',
  }).format(date);
}

async function copyAddress(label: string, address: string | null) {
  if (!address) {
    Alert.alert('Adres bulunamadı', 'Kopyalanacak adres bilgisi yok.');
    return;
  }

  try {
    await Clipboard.setStringAsync(address);
    Alert.alert('Kopyalandı', `${label} panoya kopyalandı.`);
  } catch {
    Alert.alert('Hata', 'Adres panoya kopyalanamadı.');
  }
}

export default function DriverScreen() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loads, setLoads] = useState<DriverLoad[]>([]);
  const [loadTab, setLoadTab] = useState<'active' | 'history'>('active');
  const [selectedHistoryLoad, setSelectedHistoryLoad] = useState<DriverLoad | null>(null);
  const [highlightedLoadId, setHighlightedLoadId] = useState<string | null>(null);
  const [loadsLoaded, setLoadsLoaded] = useState(false);
  const [driverDetails, setDriverDetails] = useState<DriverDetails | null>(null);
  const [vehicleLoyalty, setVehicleLoyalty] = useState<DriverVehicleLoyalty | null>(null);
  const [loyaltyLoading, setLoyaltyLoading] = useState(false);
  const [error, setError] = useState('');
  const [evidence, setEvidence] = useState<LoadEvidence[]>([]);
  const [uploading, setUploading] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [trackingBusy, setTrackingBusy] = useState(false);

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
      setLoyaltyLoading(true);
      const { data: loyaltyData, error: loyaltyError } = await supabase.rpc(
        'get_my_vehicle_loyalty'
      );
      if (loyaltyError) throw loyaltyError;
      setVehicleLoyalty(
        Array.isArray(loyaltyData) && loyaltyData.length > 0
          ? loyaltyData[0] as DriverVehicleLoyalty
          : null
      );
      setLoyaltyLoading(false);


      const { data, error: loadError } = await supabase.rpc(
        'get_my_driver_loads_v3'
      );

      if (loadError) throw loadError;

      const driverLoads = (data ?? []) as DriverLoad[];
      setLoads(driverLoads);
      setLoadsLoaded(true);

      if (driverLoads.length > 0) {
        const { data: evidenceData, error: evidenceError } = await supabase
          .from('load_stage_evidence')
          .select('id, load_id, stage, evidence_type, file_path, review_status, rejection_reason, invoice_amount, invoice_currency')
          .in('load_id', driverLoads.map(load => load.id))
          .order('uploaded_at', { ascending: false });

        if (evidenceError) throw evidenceError;
        setEvidence((evidenceData ?? []) as LoadEvidence[]);
      } else {
        setEvidence([]);
      }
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

  useEffect(() => {
    let active = true;

    const handleNotification = (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data as {
        screen?: string;
        loadId?: string;
      };

      if (data?.screen !== 'driver' || typeof data.loadId !== 'string') return;

      setHighlightedLoadId(data.loadId);
      void fetchLoads();
    };

    const subscription =
      Notifications.addNotificationResponseReceivedListener(handleNotification);

    void Notifications.getLastNotificationResponseAsync().then(response => {
      if (active && response) handleNotification(response);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [fetchLoads]);

  const uploadEvidence = async (
    load: DriverLoad,
    stage: string,
    evidenceType: string,
    asset: { uri: string; name: string; mimeType?: string | null; size?: number | null }
  ) => {
    if (!driverDetails?.driver_id) {
      Alert.alert('Hata', 'Sürücü kimliği bulunamadı.');
      return;
    }

    if (asset.size && asset.size > 20 * 1024 * 1024) {
      Alert.alert('Dosya çok büyük', 'En fazla 20 MB boyutunda dosya yükleyebilirsiniz.');
      return;
    }

    setUploading(true);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error('Oturum bilgisi alınamadı.');

      const file = new File(asset.uri);
      const buffer = await file.arrayBuffer();
      const safeName = asset.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${user.id}/${load.id}/${Date.now()}_${safeName}`;
      const contentType = asset.mimeType || 'application/octet-stream';

      const { error: storageError } = await supabase.storage
        .from('els-load-evidence')
        .upload(path, buffer, { contentType, upsert: false });

      if (storageError) throw storageError;

      const record: Record<string, unknown> = {
        load_id: load.id,
        driver_id: driverDetails.driver_id,
        stage,
        evidence_type: evidenceType,
        file_path: path,
        uploaded_by: user.id,
      };

      if (evidenceType === 'loading_photo') {
        record.loading_photo_kind = driverDetails.trailer_plate
          ? 'tractor_trailer_plate_and_cargo'
          : 'light_vehicle_plate_and_cargo';
      }

      const { error: insertError } = await supabase
        .from('load_stage_evidence')
        .insert(record);

      if (insertError) {
        await supabase.storage.from('els-load-evidence').remove([path]);
        throw insertError;
      }

      Alert.alert('Başarılı', 'Belgeniz yönetici onayına gönderildi.');
      await fetchLoads();
    } catch (e) {
      const detail = e instanceof Error
        ? e.message
        : typeof e === 'object' && e !== null
          ? JSON.stringify(e)
          : String(e);
      Alert.alert('Yükleme hatası', detail || 'Bilinmeyen yükleme hatası');
    } finally {
      setUploading(false);
    }
  };

  const takeEvidencePhoto = async (
    load: DriverLoad,
    stage: string,
    evidenceType: string
  ) => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Kamera izni', 'Belge fotoğrafı çekmek için kamera izni vermelisiniz.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (result.canceled || !result.assets?.[0]) return;
    const photo = result.assets[0];

    await uploadEvidence(load, stage, evidenceType, {
      uri: photo.uri,
      name: photo.fileName || `${evidenceType}.jpg`,
      mimeType: photo.mimeType || 'image/jpeg',
      size: photo.fileSize,
    });
  };


  const onRefresh = () => {
    setRefreshing(true);
    fetchLoads();
  };

  const activeLoads = loads.filter(load =>
    ['assigned', 'accepted', 'loading', 'in_transit'].includes(load.status)
  );
  const completedLoads = loads.filter(load =>
    ['delivered', 'completed'].includes(load.status)
  );

  const activeLoad = loads.some(load =>
    ['assigned', 'accepted', 'loading', 'in_transit'].includes(load.status)
  );

  useEffect(() => {
    let mounted = true;
    Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME)
      .then(value => {
        if (mounted) setTracking(value);
      })
      .catch(() => {
        if (mounted) setTracking(false);
      });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!loadsLoaded || activeLoad || !tracking || trackingBusy) return;

    Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME)
      .then(() => {
        setTracking(false);
        Alert.alert(
          'Sefer takibi sona erdi',
          'Aktif sefer kalmadığı için GPS konum gönderimi durduruldu.'
        );
      })
      .catch(error => {
        console.warn('GPS otomatik durdurulamadı:', error);
      });
  }, [loadsLoaded, activeLoad, tracking, trackingBusy]);

  const toggleLocationTracking = async () => {
    if (trackingBusy) return;

    setTrackingBusy(true);
    try {
      if (tracking) {
        await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
        setTracking(false);
        Alert.alert('GPS takibi durduruldu', 'Konum gönderimi durduruldu.');
        return;
      }

      if (!activeLoad) {
        Alert.alert('Aktif sefer yok', 'GPS takibi yalnızca atanmış aktif taşımanız varken başlatılabilir.');
        return;
      }

      const notificationPermission = await Notifications.getPermissionsAsync();
      if (!notificationPermission.granted) {
        const requested = await Notifications.requestPermissionsAsync();
        if (!requested.granted) {
          Alert.alert(
            'Bildirim izni gerekli',
            'GPS takibi sırasında telefonunuzda takip bildiriminin gösterilebilmesi için bildirim izni vermelisiniz.'
          );
          return;
        }
      }

      const foreground = await Location.requestForegroundPermissionsAsync();
      if (foreground.status !== 'granted') {
        Alert.alert('Konum izni gerekli', 'Sefer takibi için konum iznine izin vermelisiniz.');
        return;
      }

      const background = await Location.requestBackgroundPermissionsAsync();
      if (background.status !== 'granted') {
        Alert.alert(
          'Arka plan izni gerekli',
          'Telefon ekranı kapalıyken konum gönderebilmek için uygulama ayarlarından arka plan konum iznini etkinleştirin.'
        );
        return;
      }

      await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 30000,
        distanceInterval: 100,
        foregroundService: {
          notificationTitle: 'Lunaris sefer takibi açık',
          notificationBody: 'Aktif taşımanız sırasında konumunuz gönderiliyor.',
          killServiceOnDestroy: false,
        },
      });

      setTracking(true);
      Alert.alert('GPS takibi başladı', 'Aktif seferiniz boyunca konumunuz arka planda da gönderilecektir.');
    } catch (e) {
      Alert.alert('GPS hatası', e instanceof Error ? e.message : 'Konum takibi başlatılamadı.');
    } finally {
      setTrackingBusy(false);
    }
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

        <View style={s.loyaltyBox}>
          <Text style={s.loyaltyTitle}>ARACINIZIN SADAKAT İLERLEMESİ</Text>
          {loyaltyLoading ? (
            <ActivityIndicator color="#D9A441" />
          ) : !vehicleLoyalty ? (
            <Text style={s.loyaltyInfo}>Henüz size araç atanmamış.</Text>
          ) : (
            <>
              <Text style={s.loyaltyCount}>
                {vehicleLoyalty.plate_number} · {vehicleLoyalty.completed_load_count} / 20 tamamlanmış yük
              </Text>
              <View style={s.loyaltyTrack}>
                <View
                  style={[
                    s.loyaltyProgress,
                    { width: `${vehicleLoyalty.progress_count * 5}%` },
                  ]}
                />
              </View>
              {vehicleLoyalty.is_eligible ? (
                <Text style={s.loyaltySuccess}>
                  Tebrikler, sadakat programına hak kazandınız. Bu sayede sabit hatlarda kontenjan boşluğuna göre isteğiniz doğrultusunda teklif alacaksınız.
                </Text>
              ) : (
                <Text style={s.loyaltyInfo}>
                  Hak kazanmak için {20 - vehicleLoyalty.completed_load_count} tamamlanmış yük kaldı.
                </Text>
              )}
            </>
          )}
        </View>

        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#E5EAF0' }}>
          <Text style={{ color: '#172B4D', fontSize: 15, fontWeight: '800', marginBottom: 6 }}>SEFER GPS TAKİBİ</Text>
          <Text style={{ color: '#667085', fontSize: 12, lineHeight: 18, marginBottom: 12 }}>
            Aktif taşımanız sırasında konumunuz Lunaris yönetim paneline gönderilir. Takip açıkken telefonunuzda kalıcı bildirim görünür.
          </Text>
          <Pressable
            disabled={trackingBusy || (!activeLoad && !tracking)}
            onPress={toggleLocationTracking}
            style={{
              backgroundColor: tracking ? '#A83232' : activeLoad ? '#D9A441' : '#AEB7C2',
              padding: 14,
              borderRadius: 10,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: tracking ? '#FFFFFF' : '#172B4D', fontWeight: '800' }}>
              {trackingBusy ? 'İŞLEM YAPILIYOR...' : tracking ? 'GPS TAKİBİNİ DURDUR' : activeLoad ? 'SEFER TAKİBİNİ BAŞLAT' : 'AKTİF SEFER BEKLENİYOR'}
            </Text>
          </Pressable>
          <Text style={{ color: tracking ? '#18804A' : '#667085', fontSize: 12, marginTop: 9, textAlign: 'center' }}>
            {tracking ? 'GPS takibi açık' : 'GPS takibi kapalı'}
          </Text>
        </View>

        <View style={s.loadTabs}>
          <Pressable
            style={[s.loadTab, loadTab === 'active' && s.loadTabActive]}
            onPress={() => setLoadTab('active')}
          >
            <Text style={[s.loadTabText, loadTab === 'active' && s.loadTabTextActive]}>
              AKTİF YÜKLER ({activeLoads.length})
            </Text>
          </Pressable>
          <Pressable
            style={[s.loadTab, loadTab === 'history' && s.loadTabActive]}
            onPress={() => setLoadTab('history')}
          >
            <Text style={[s.loadTabText, loadTab === 'history' && s.loadTabTextActive]}>
              TESLİM EDİLENLER ({completedLoads.length})
            </Text>
          </Pressable>
        </View>

        {loadTab === 'active' ? (
          <>
        <View style={s.summary}>
          <Text style={s.summaryLabel}>AKTİF YÜKLER</Text>
          <Text style={s.summaryNumber}>{activeLoads.length}</Text>
        </View>

        {error ? (
          <View style={s.errorBox}>
            <Text style={s.errorText}>Yükler alınırken hata oluştu: {error}</Text>
            <Pressable style={s.retryButton} onPress={onRefresh}>
              <Text style={s.retryText}>TEKRAR DENE</Text>
            </Pressable>
          </View>
        ) : activeLoads.length === 0 ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>Henüz atanmış yük yok</Text>
            <Text style={s.emptyText}>Size bir taşıma görevi atandığında burada görünecek.</Text>
          </View>
        ) : (
          activeLoads.map((load) => (
            <View key={load.id} style={[s.card, highlightedLoadId === load.id && s.highlightedCard]}>
              <View style={s.cardTop}>
                <Text style={s.loadNumber}>Yük: {load.load_number || 'Numara bekleniyor'}</Text>
                <Text style={s.status}>{statusNames[load.status] || load.status}</Text>
              </View>

              <Text style={s.fieldLabel}>YÜKLEME ADRESİ</Text>
              <Text style={s.fieldValue}>{load.pickup_address || 'Belirtilmedi'}</Text>
              <Pressable
                style={s.addressCopyButton}
                onPress={() => copyAddress('Yükleme adresi', load.pickup_address)}
              >
                <Text style={s.addressCopyButtonText}>ADRESİ KOPYALA</Text>
              </Pressable>

              <Text style={s.fieldLabel}>TESLİMAT ADRESİ</Text>
              <Text style={s.fieldValue}>{load.delivery_address || 'Belirtilmedi'}</Text>
              <Pressable
                style={s.addressCopyButton}
                onPress={() => copyAddress('Teslimat adresi', load.delivery_address)}
              >
                <Text style={s.addressCopyButtonText}>ADRESİ KOPYALA</Text>
              </Pressable>

              {(load.pickup_customs_location || load.delivery_customs_location || load.customs_location) ? (
                <>
                  {!!load.pickup_customs_location && <>
                    <Text style={s.fieldLabel}>ALIŞ GÜMRÜĞÜ</Text>
                    <Text style={s.fieldValue}>{load.pickup_customs_location}</Text>
                    <Pressable
                      style={s.addressCopyButton}
                      onPress={() => copyAddress('Alış gümrüğü adresi', load.pickup_customs_location)}
                    >
                      <Text style={s.addressCopyButtonText}>ALIŞ GÜMRÜĞÜNÜ KOPYALA</Text>
                    </Pressable>
                  </>}
                  {!!(load.delivery_customs_location || load.customs_location) && <>
                    <Text style={s.fieldLabel}>TESLİMAT GÜMRÜĞÜ</Text>
                    <Text style={s.fieldValue}>{load.delivery_customs_location || load.customs_location}</Text>
                    <Pressable
                      style={s.addressCopyButton}
                      onPress={() => copyAddress('Teslimat gümrüğü adresi', load.delivery_customs_location || load.customs_location)}
                    >
                      <Text style={s.addressCopyButtonText}>TESLİMAT GÜMRÜĞÜNÜ KOPYALA</Text>
                    </Pressable>
                  </>}
                </>
              ) : null}

              <View style={s.details}>
                <Text style={s.detail}>Yük: {load.cargo_type || 'Belirtilmedi'}</Text>
                <Text style={s.detail}>Tonaj: {load.tonnage ?? 'Belirtilmedi'} ton</Text>
              </View>

              {load.cargo_description ? (
                <Text style={s.description}>{load.cargo_description}</Text>
              ) : null}

              <Text style={s.date}>
                Yükleme tarihi: {formatTurkishDateTime(load.pickup_at)}
              </Text>
              <Text style={s.date}>
                Teslimat tarihi: {formatTurkishDateTime(load.delivery_at)}
              </Text>

              <View style={s.evidenceSection}>
                <Text style={s.evidenceTitle}>BELGELER VE ONAY DURUMLARI</Text>

                {['assigned', 'accepted', 'loading'].includes(load.status) ? (
                  <>
                    <Text style={s.evidenceSubtitle}>YÜKLEME BELGELERİ</Text>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'loading', 'loading_photo')}>
                      <Text style={s.uploadButtonText}>KAMERA AÇ – ARAÇ VE YÜK FOTOĞRAFI</Text>
                    </Pressable>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'loading', 'delivery_note')}>
                      <Text style={s.uploadButtonText}>İRSALİYE YÜKLE</Text>
                    </Pressable>
                  </>
                ) : null}

                {load.status === 'in_transit' ? (
                  <>
                    <Text style={s.evidenceSubtitle}>GÜMRÜK EVRAKLARI</Text>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'customs', 'packing_list')}>
                      <Text style={s.uploadButtonText}>ÇEKİ LİSTESİ YÜKLE</Text>
                    </Pressable>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'customs', 'customs_document')}>
                      <Text style={s.uploadButtonText}>GÜMRÜK EVRAKLARINI YÜKLE (ÇOKLU)</Text>
                    </Pressable>
                  </>
                ) : null}

                {load.status === 'in_transit' &&
                  evidence.some(item => item.load_id === load.id && item.stage === 'customs' && item.evidence_type === 'packing_list' && item.review_status === 'approved') &&
                  evidence.some(item => item.load_id === load.id && item.stage === 'customs' && item.evidence_type === 'customs_document' && item.review_status === 'approved') &&
                  !evidence.some(item => item.load_id === load.id && item.stage === 'customs' && item.review_status === 'pending') ? (
                  <>
                    <Text style={s.evidenceSubtitle}>TESLİMAT BELGELERİ</Text>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'delivery', 'unloading_photo')}>
                      <Text style={s.uploadButtonText}>KAMERA AÇ – BOŞALTMA FOTOĞRAFI</Text>
                    </Pressable>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'delivery', 'signed_cmr')}>
                      <Text style={s.uploadButtonText}>İMZALI CMR YÜKLE</Text>
                    </Pressable>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'delivery', 'carrier_invoice')}>
                      <Text style={s.uploadButtonText}>KAMERA AÇ – TAŞIYICI FATURASI ÇEK</Text>
                    </Pressable>
                  </>
                ) : null}

                {evidence.filter(item => item.load_id === load.id).map(item => (
                  <Text key={item.id} style={s.evidenceStatus}>
                    {item.evidence_type}: {item.review_status === 'approved' ? 'Onaylandı' : item.review_status === 'rejected' ? `Reddedildi – ${item.rejection_reason || 'Yeniden yükleyin'}` : 'Yönetici onayı bekleniyor'}
                  </Text>
                ))}
                {uploading ? <Text style={s.uploadingText}>Belge yükleniyor...</Text> : null}
              </View>
            </View>
          ))
        )}


          </>
        ) : (
          <>
            <View style={s.summary}>
              <Text style={s.summaryLabel}>TAMAMLANAN YÜKLER</Text>
              <Text style={s.summaryNumber}>{completedLoads.length}</Text>
            </View>

            {completedLoads.length === 0 ? (
              <View style={s.empty}>
                <Text style={s.emptyTitle}>Henüz teslim edilmiş yük yok</Text>
                <Text style={s.emptyText}>
                  Teslim edilen seferleriniz burada görünecek.
                </Text>
              </View>
            ) : completedLoads.map(load => (
              <Pressable
                key={load.id}
                style={s.historyRow}
                onPress={() => setSelectedHistoryLoad(load)}
              >
                <View style={s.historyRowTop}>
                  <Text style={s.historyNumber}>
                    {load.load_number || 'Yük numarası bekleniyor'}
                  </Text>
                  <Text style={s.historyStatus}>
                    {statusNames[load.status] || load.status}
                  </Text>
                </View>
                <Text style={s.historyRoute} numberOfLines={2}>
                  {load.pickup_address || 'Belirtilmedi'} → {load.delivery_address || 'Belirtilmedi'}
                </Text>
                <Text style={s.historyMeta}>
                  Teslimat: {formatTurkishDateTime(load.delivery_at)}
                </Text>
                <Text style={s.historyMeta}>Detayları görmek için dokunun</Text>
              </Pressable>
            ))}

            <Modal
              visible={selectedHistoryLoad !== null}
              transparent
              animationType="fade"
              onRequestClose={() => setSelectedHistoryLoad(null)}
            >
              <View style={s.historyModalBackdrop}>
                <View style={s.historyModalCard}>
                  <ScrollView>
                    <Text style={s.historyModalTitle}>TAMAMLANAN YÜK DETAYI</Text>
                    <Text style={s.historyNumber}>
                      {selectedHistoryLoad?.load_number || 'Yük'}
                    </Text>
                    <Text style={s.historyStatus}>
                      {selectedHistoryLoad ? statusNames[selectedHistoryLoad.status] || selectedHistoryLoad.status : ''}
                    </Text>

                    <Text style={s.fieldLabel}>YÜKLEME ADRESİ</Text>
                    <Text style={s.fieldValue}>{selectedHistoryLoad?.pickup_address || 'Belirtilmedi'}</Text>

                    <Text style={s.fieldLabel}>TESLİMAT ADRESİ</Text>
                    <Text style={s.fieldValue}>{selectedHistoryLoad?.delivery_address || 'Belirtilmedi'}</Text>

                    {!!selectedHistoryLoad?.pickup_customs_location && <>
                      <Text style={s.fieldLabel}>ALIŞ GÜMRÜĞÜ</Text>
                      <Text style={s.fieldValue}>{selectedHistoryLoad.pickup_customs_location}</Text>
                    </>}
                    {!!(selectedHistoryLoad?.delivery_customs_location || selectedHistoryLoad?.customs_location) && <>
                      <Text style={s.fieldLabel}>TESLİMAT GÜMRÜĞÜ</Text>
                      <Text style={s.fieldValue}>{selectedHistoryLoad?.delivery_customs_location || selectedHistoryLoad?.customs_location}</Text>
                    </>}

                    <Text style={s.fieldLabel}>YÜK BİLGİSİ</Text>
                    <Text style={s.fieldValue}>{selectedHistoryLoad?.cargo_type || 'Belirtilmedi'}</Text>
                    <Text style={s.fieldValue}>
                      Tonaj: {selectedHistoryLoad?.tonnage ?? 'Belirtilmedi'} ton
                    </Text>
                    {selectedHistoryLoad?.cargo_description ? (
                      <Text style={s.fieldValue}>{selectedHistoryLoad.cargo_description}</Text>
                    ) : null}

                    <Text style={s.fieldLabel}>TARİHLER</Text>
                    <Text style={s.fieldValue}>
                      Yükleme: {formatTurkishDateTime(selectedHistoryLoad?.pickup_at ?? null)}
                    </Text>
                    <Text style={s.fieldValue}>
                      Teslimat: {formatTurkishDateTime(selectedHistoryLoad?.delivery_at ?? null)}
                    </Text>

                    <Text style={s.fieldLabel}>BELGE VE ONAY DURUMLARI</Text>
                    {selectedHistoryLoad && evidence.filter(item => item.load_id === selectedHistoryLoad.id).length > 0 ? (
                      evidence.filter(item => item.load_id === selectedHistoryLoad.id).map(item => (
                        <Text key={item.id} style={s.evidenceStatus}>
                          {item.evidence_type}: {item.review_status === 'approved' ? 'Onaylandı' : item.review_status === 'rejected' ? `Reddedildi – ${item.rejection_reason || 'Yeniden yükleyin'}` : 'Yönetici onayı bekleniyor'}
                        </Text>
                      ))
                    ) : (
                      <Text style={s.historyMeta}>Kayıtlı belge bulunmuyor.</Text>
                    )}
                  </ScrollView>

                  <Pressable
                    style={s.historyCloseButton}
                    onPress={() => setSelectedHistoryLoad(null)}
                  >
                    <Text style={s.uploadButtonText}>KAPAT</Text>
                  </Pressable>
                </View>
              </View>
            </Modal>
          </>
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
  loyaltyBox: {
    backgroundColor: '#FFF9EC',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#F0DDAF',
  },
  loyaltyTitle: {
    color: '#10243E',
    fontSize: 11,
    fontWeight: '900',
  },
  loyaltyCount: {
    color: '#68768A',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 9,
  },
  loyaltyTrack: {
    height: 9,
    backgroundColor: '#E4E9F0',
    borderRadius: 8,
    overflow: 'hidden',
  },
  loyaltyProgress: {
    height: '100%',
    backgroundColor: '#D9A441',
    borderRadius: 8,
  },
  loyaltyInfo: {
    color: '#68768A',
    fontSize: 11,
    marginTop: 8,
  },
  loyaltySuccess: {
    color: '#267044',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
    marginTop: 9,
  },
  summary: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 18, marginBottom: 16 },
  summaryLabel: { color: '#68768A', fontSize: 12, fontWeight: '800' },
  summaryNumber: { color: '#10243E', fontSize: 30, fontWeight: '900', marginTop: 5 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 24, alignItems: 'center' },
  emptyTitle: { color: '#10243E', fontSize: 17, fontWeight: '800' },
  emptyText: { color: '#68768A', fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 17, marginBottom: 14, borderWidth: 1, borderColor: '#E3E8EF' },
  highlightedCard: { borderColor: '#D9A441', borderWidth: 3, backgroundColor: '#FFF9EA' },
  cardTop: { marginBottom: 16 },
  loadNumber: { color: '#10243E', fontSize: 17, fontWeight: '900' },
  status: { color: '#9A6A12', fontSize: 13, fontWeight: '800', marginTop: 7 },
  fieldLabel: { color: '#8995A5', fontSize: 10, fontWeight: '900', marginTop: 12 },
  fieldValue: { color: '#24364B', fontSize: 14, fontWeight: '600', marginTop: 4, lineHeight: 20 },
  addressCopyButton: { backgroundColor: '#C89535', paddingVertical: 11, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center', alignSelf: 'flex-start', marginTop: 9 },
  addressCopyButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  details: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 16 },
  detail: { color: '#24364B', fontSize: 13, fontWeight: '700' },
  description: { color: '#68768A', fontSize: 13, marginTop: 12 },
  date: { color: '#68768A', fontSize: 12, marginTop: 14 },
  evidenceSection: { marginTop: 20, paddingTop: 15, borderTopWidth: 1, borderTopColor: '#E3E8EF' },
  evidenceTitle: { color: '#10243E', fontSize: 13, fontWeight: '900', marginBottom: 10 },
  evidenceSubtitle: { color: '#9A6A12', fontSize: 11, fontWeight: '900', marginTop: 10, marginBottom: 7 },
  uploadButton: { backgroundColor: '#10243E', padding: 12, borderRadius: 9, alignItems: 'center', marginBottom: 8 },
  uploadButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', textAlign: 'center' },
  evidenceStatus: { color: '#526174', fontSize: 12, marginTop: 7, lineHeight: 18 },
  uploadingText: { color: '#9A6A12', fontSize: 12, fontWeight: '800', marginTop: 8 },
  errorBox: { backgroundColor: '#FFF0F0', borderRadius: 12, padding: 16 },
  errorText: { color: '#A12B2B', fontSize: 13 },
  retryButton: { marginTop: 12, padding: 10, backgroundColor: '#10243E', borderRadius: 8, alignItems: 'center' },
  retryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  refreshButton: { backgroundColor: '#10243E', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 8 },
  refreshText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },

  loadTabs: {
    flexDirection: 'row',
    backgroundColor: '#E7ECF3',
    borderRadius: 10,
    padding: 4,
    marginBottom: 16,
  },
  loadTab: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 5,
    borderRadius: 8,
    alignItems: 'center',
  },
  loadTabActive: { backgroundColor: '#10243E' },
  loadTabText: {
    color: '#526176',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  loadTabTextActive: { color: '#FFFFFF' },
  historyRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 13,
    marginBottom: 9,
    borderWidth: 1,
    borderColor: '#E4E9F0',
  },
  historyRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  historyNumber: {
    color: '#10243E',
    fontSize: 14,
    fontWeight: '900',
  },
  historyStatus: {
    color: '#267044',
    backgroundColor: '#E5F4EA',
    fontSize: 9,
    fontWeight: '900',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    overflow: 'hidden',
  },
  historyRoute: {
    color: '#34445A',
    fontSize: 12,
    marginTop: 8,
  },
  historyMeta: {
    color: '#68768A',
    fontSize: 11,
    marginTop: 7,
  },
  historyModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  historyModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 20,
    width: '100%',
    maxHeight: '85%',
  },
  historyModalTitle: {
    color: '#9A6A12',
    fontSize: 11,
    fontWeight: '900',
    marginBottom: 12,
  },
  historyCloseButton: {
    backgroundColor: '#10243E',
    padding: 14,
    borderRadius: 9,
    alignItems: 'center',
    marginTop: 14,
  },
});
