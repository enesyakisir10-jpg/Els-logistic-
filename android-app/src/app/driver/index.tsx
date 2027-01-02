import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {View, Text, Image, StyleSheet, ActivityIndicator, Modal,
  ScrollView, Pressable, RefreshControl, TextInput, Alert} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';
import { useTranslations } from '../../i18n/translations';
import { useLanguage } from '../../i18n/LanguageContext';
import LanguageSelector from '../../components/LanguageSelector';
import TutorialGuide from '../../components/TutorialGuide';
import PanelDrawer from '../../components/PanelDrawer';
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

type DriverNextLoad = {
  id: string;
  load_number: string | null;
  pickup_city: string | null;
  delivery_city: string | null;
  cargo_type: string | null;
  cargo_description: string | null;
  tonnage: number | null;
  pickup_at: string | null;
  delivery_at: string | null;
};

function getStatusNames(t: ReturnType<typeof useTranslations>): Record<string, string> {
  return {
    assigned: t.assigned,
    accepted: t.accepted,
    loading: t.loading,
    in_transit: t.inTransit,
    delivered: t.delivered,
    completed: t.completed,
  };
}

function formatDateTime(value: string | null, language: string, includeTime = true): string {
  if (!value) return language === 'tr' ? 'Belirtilmedi' :
    language === 'ro' ? 'Nespecificat' :
    language === 'bg' ? 'Не е посочено' :
    language === 'pl' ? 'Nie określono' : 'Not specified';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const locales: Record<string, string> = {
    tr: 'tr-TR', en: 'en-GB', ro: 'ro-RO', bg: 'bg-BG', pl: 'pl-PL'
  };
  return new Intl.DateTimeFormat(locales[language] || 'en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' as const } : {}),
    timeZone: 'Europe/Istanbul',
  }).format(date);
}

async function copyAddress(label: string, address: string | null, t: ReturnType<typeof useTranslations>) {
  if (!address) {
    Alert.alert(t.addressMissingTitle, t.addressMissing);
    return;
  }

  try {
    await Clipboard.setStringAsync(address);
    Alert.alert(t.copiedTitle, `${label} ${t.copiedMessage}`);
  } catch {
    Alert.alert(t.errorTitle, t.copyFailed);
  }
}

export default function DriverScreen() {
  const { language } = useLanguage();
  const t = useTranslations(language);
  const statusNames = getStatusNames(t);
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loads, setLoads] = useState<DriverLoad[]>([]);
  const [nextLoad, setNextLoad] = useState<DriverNextLoad | null>(null);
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
  const [trackingMode, setTrackingMode] = useState<'manual' | 'auto' | null>(null);
  const [trackingModeLoaded, setTrackingModeLoaded] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [showLoyaltyDetails, setShowLoyaltyDetails] = useState(false);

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

      const {
        data: nextLoadData,
        error: nextLoadError
      } = await supabase.rpc('get_my_driver_next_load');

      if (nextLoadError) throw nextLoadError;

      const nextLoads = (nextLoadData ?? []) as DriverNextLoad[];
      setNextLoad(nextLoads.length > 0 ? nextLoads[0] : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.loadsFailed);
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
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const subscribeToAddressUpdates = async () => {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (!active || authError || !user) return;

      channel = supabase
        .channel(`driver:${user.id}`, { config: { private: true } })
        .on('broadcast', { event: 'load_addresses_updated' }, () => {
          if (active) void fetchLoads();
        })
        .subscribe();
    };

    void subscribeToAddressUpdates();

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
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
      Alert.alert(t.errorTitle, t.driverIdMissing);
      return;
    }

    if (asset.size && asset.size > 20 * 1024 * 1024) {
      Alert.alert(t.fileTooLarge, t.fileSizeLimit);
      return;
    }

    setUploading(true);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error(t.sessionMissing);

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

      Alert.alert(t.successTitle, t.documentSubmitted);
      await fetchLoads();
    } catch (e) {
      const detail = e instanceof Error
        ? e.message
        : typeof e === 'object' && e !== null
          ? JSON.stringify(e)
          : String(e);
      Alert.alert(t.uploadError, detail || t.unknownUploadError);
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
      Alert.alert(t.cameraPermission, t.cameraPermissionInfo);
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

  const autoStartAttempted = useRef(false);

  const startLocationTracking = useCallback(async (mode: 'manual' | 'auto') => {
    if (trackingBusy) return;
    setTrackingBusy(true);
    let consentEnabled = false;

    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        Alert.alert(t.locationServicesDisabled, t.enableLocationServices);
        return;
      }

      const notificationPermission = await Notifications.getPermissionsAsync();
      if (!notificationPermission.granted) {
        const requested = await Notifications.requestPermissionsAsync();
        if (!requested.granted) {
          Alert.alert(t.notificationPermission, t.notificationPermissionInfo);
          return;
        }
      }

      const foreground = await Location.requestForegroundPermissionsAsync();
      if (foreground.status !== 'granted') {
        Alert.alert(t.locationPermission, t.locationPermissionInfo);
        return;
      }

      const background = await Location.requestBackgroundPermissionsAsync();
      if (background.status !== 'granted') {
        Alert.alert(t.backgroundPermission, t.backgroundPermissionInfo);
        return;
      }

      const { error: consentError } = await supabase.rpc('set_my_gps_sharing', {
        p_enabled: true,
      });
      if (consentError) throw consentError;
      consentEnabled = true;

      await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 30000,
        distanceInterval: 100,
        foregroundService: {
          notificationTitle: t.gpsNotificationTitle,
          notificationBody: t.gpsNotificationBody,
          killServiceOnDestroy: false,
        },
      });

      try {
        const initialLocation = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const { latitude, longitude, accuracy, speed, heading } = initialLocation.coords;
        const { error: locationError } = await supabase.rpc(
          'record_my_vehicle_location',
          {
            p_latitude: latitude,
            p_longitude: longitude,
            p_accuracy_m: accuracy,
            p_speed_mps: speed,
            p_heading_deg: heading,
            p_recorded_at: new Date(initialLocation.timestamp).toISOString(),
          }
        );
        if (locationError) {
          console.warn('İlk GPS konumu kaydedilemedi:', locationError.message);
        }
      } catch (initialLocationError) {
        console.warn('İlk GPS konumu alınamadı:', initialLocationError);
      }

      await AsyncStorage.setItem('@lunaris/gps_tracking_mode', mode);
      setTrackingMode(mode);
      setTracking(true);
      if (mode === 'manual') Alert.alert(t.gpsStarted, t.gpsStartedInfo);
    } catch (e) {
      try {
        const started = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
        if (started) {
          await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
        }
      } catch (cleanupError) {
        console.warn('Başarısız GPS başlangıcında servis durdurulamadı:', cleanupError);
      }

      if (consentEnabled) {
        try {
          const { error } = await supabase.rpc('set_my_gps_sharing', {
            p_enabled: false,
          });
          if (error) throw error;
        } catch (cleanupError) {
          console.warn('GPS paylaşım izni kapatılamadı:', cleanupError);
        }
      }

      try {
        await AsyncStorage.removeItem('@lunaris/gps_tracking_mode');
      } catch (cleanupError) {
        console.warn('GPS takip modu temizlenemedi:', cleanupError);
      }

      Alert.alert(t.gpsError, e instanceof Error ? e.message : t.gpsStartFailed);
    } finally {
      setTrackingBusy(false);
    }
  }, [trackingBusy, t]);
  useEffect(() => {
    let mounted = true;

    const restoreTracking = async () => {
      try {
        const [started, savedMode] = await Promise.all([
          Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME),
          AsyncStorage.getItem('@lunaris/gps_tracking_mode'),
        ]);

        if (!mounted) return;
        setTracking(started);

        if (started) {
          setTrackingMode(savedMode === 'auto' ? 'auto' : 'manual');
        } else {
          setTrackingMode(null);
          await AsyncStorage.removeItem('@lunaris/gps_tracking_mode');
        }
      } catch {
        if (mounted) {
          setTracking(false);
          setTrackingMode(null);
        }
      } finally {
        if (mounted) setTrackingModeLoaded(true);
      }
    };

    void restoreTracking();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!loadsLoaded || !trackingModeLoaded) return;

    if (!activeLoad) {
      autoStartAttempted.current = false;
      return;
    }

    if (tracking) {
      if (trackingMode === 'manual') autoStartAttempted.current = true;
      return;
    }

    if (trackingBusy || autoStartAttempted.current) return;

    autoStartAttempted.current = true;
    void startLocationTracking('auto');
  }, [loadsLoaded, trackingModeLoaded, activeLoad, tracking, trackingMode, trackingBusy, startLocationTracking]);

  useEffect(() => {
    if (!loadsLoaded || !trackingModeLoaded || activeLoad || !tracking || trackingMode !== 'auto' || trackingBusy) return;

    const stopAutomaticTracking = async () => {
      setTrackingBusy(true);
      try {
        const started = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
        if (started) {
          await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
        }

        setTracking(false);
        setTrackingMode(null);

        try {
          await AsyncStorage.removeItem('@lunaris/gps_tracking_mode');
        } catch (storageError) {
          console.warn('GPS takip modu temizlenemedi:', storageError);
        }

        const { error: consentError } = await supabase.rpc('set_my_gps_sharing', {
          p_enabled: false,
        });
        if (consentError) {
          throw new Error('Cihazdaki GPS durduruldu ancak sunucu paylaşım izni kapatılamadı: ' + consentError.message);
        }

        Alert.alert(t.tripEnded, t.noActiveTripGps);
      } catch (error) {
        console.warn('GPS otomatik durdurma hatası:', error);
        Alert.alert(t.gpsError, error instanceof Error ? error.message : t.gpsStartFailed);
      } finally {
        setTrackingBusy(false);
      }
    };

    void stopAutomaticTracking();
  }, [loadsLoaded, trackingModeLoaded, activeLoad, tracking, trackingMode, trackingBusy, t]);

  const toggleLocationTracking = async () => {
    if (trackingBusy) return;

    if (tracking) {
      autoStartAttempted.current = true;
      setTrackingBusy(true);
      try {
        const started = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
        if (started) {
          await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
        }

        setTracking(false);
        setTrackingMode(null);

        try {
          await AsyncStorage.removeItem('@lunaris/gps_tracking_mode');
        } catch (storageError) {
          console.warn('GPS takip modu temizlenemedi:', storageError);
        }

        const { error: consentError } = await supabase.rpc('set_my_gps_sharing', {
          p_enabled: false,
        });
        if (consentError) {
          throw new Error('Cihazdaki GPS durduruldu ancak sunucu paylaşım izni kapatılamadı: ' + consentError.message);
        }

        Alert.alert(t.gpsStopped, t.locationStopped);
      } catch (e) {
        Alert.alert(t.gpsError, e instanceof Error ? e.message : t.gpsStartFailed);
      } finally {
        setTrackingBusy(false);
      }
      return;
    }

    await startLocationTracking('manual');
  };

  if (checking) {
    return <View style={s.center}><ActivityIndicator size="large" color="#D9A441" /></View>;
  }

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Pressable style={s.menuButton} onPress={() => setDrawerVisible(true)}>
          <Text style={s.menuButtonText}>☰</Text>
        </Pressable>
        <View style={s.brandRow}>
          <Text style={s.brand}>LUNARIS GROUP</Text>
          <Image
            source={require('../../../assets/images/lunaris-logo.png')}
            style={s.brandLogo}
            resizeMode="contain"
          />
        </View>
        <Text style={s.heading}>{t.driverPanel}</Text>
        <Text style={s.subheading}>{t.driverSubtitle}</Text>
        <LanguageSelector />
        <TutorialGuide role="driver" />
      </View>

      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#D9A441" />}
      >
        <View style={s.profileCard}>
          <Text style={s.profileTitle}>{t.driverInfo}</Text>
          <Text style={s.profileName}>{driverDetails?.full_name || t.driverFallback}</Text>
          <Text style={s.profileCompany}>
            {t.driverCompanyLabel}: {driverDetails?.company_name || t.companyNotFound}
          </Text>
          <Text style={s.profileDetail}>
            {t.driverPhoneLabel}: {driverDetails?.phone || t.notRegistered}
          </Text>
          <View style={s.profileDivider} />
          <Text style={s.profileTitle}>{t.vehicleInfo}</Text>
          <Text style={s.profileDetail}>
            {t.driverPlateLabel}: {driverDetails?.plate_number || t.noVehicle}
          </Text>
          {driverDetails?.trailer_plate ? (
            <Text style={s.profileDetail}>{t.trailer}: {driverDetails.trailer_plate}</Text>
          ) : null}
          <Text style={s.profileDetail}>
            {t.driverVehicleLabel}: {[driverDetails?.brand, driverDetails?.model].filter(Boolean).join(' ') || 'Belirtilmedi'}
          </Text>
        </View>

        <View style={s.loyaltyBox}>
          <Text style={s.loyaltyTitle}>{t.driverLoyaltyTitle}</Text>
          {loyaltyLoading ? (
            <ActivityIndicator color="#D9A441" />
          ) : !vehicleLoyalty ? (
            <Text style={s.loyaltyInfo}>{t.loyaltyNoVehicle}</Text>
          ) : (
            <>
              <Text style={s.loyaltyCount}>
                {vehicleLoyalty.plate_number} · {vehicleLoyalty.completed_load_count} / 20 {t.loyaltyCount}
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
                  {t.loyaltyCongrats}
                </Text>
              ) : (
                <Text style={s.loyaltyInfo}>
                  {t.loyaltyLeft} {20 - vehicleLoyalty.completed_load_count} {t.loyaltyLeftEnd}
                </Text>
              )}
            </>
          )}
        </View>

        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#E5EAF0' }}>
          <Text style={{ color: '#172B4D', fontSize: 15, fontWeight: '800', marginBottom: 6 }}>{t.gpsTracking}</Text>
          <Text style={{ color: '#667085', fontSize: 12, lineHeight: 18, marginBottom: 12 }}>
            {t.gpsDescription}
          </Text>
          <Pressable
            disabled={trackingBusy || !trackingModeLoaded}
            onPress={toggleLocationTracking}
            style={{
              backgroundColor: tracking ? '#A83232' : '#D9A441',
              padding: 14,
              borderRadius: 10,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: tracking ? '#FFFFFF' : '#172B4D', fontWeight: '800' }}>
              {trackingBusy ? t.gpsWorking : tracking ? t.gpsStop : t.gpsStart}
            </Text>
          </Pressable>
          <Text style={{ color: tracking ? '#18804A' : '#667085', fontSize: 12, marginTop: 9, textAlign: 'center' }}>
            {tracking ? t.gpsOn : t.gpsOff}
          </Text>
        </View>

        <View style={s.loadTabs}>
          <Pressable
            style={[s.loadTab, loadTab === 'active' && s.loadTabActive]}
            onPress={() => setLoadTab('active')}
          >
            <Text style={[s.loadTabText, loadTab === 'active' && s.loadTabTextActive]}>
              {t.activeLoadsTitle} ({activeLoads.length})
            </Text>
          </Pressable>
          <Pressable
            style={[s.loadTab, loadTab === 'history' && s.loadTabActive]}
            onPress={() => setLoadTab('history')}
          >
            <Text style={[s.loadTabText, loadTab === 'history' && s.loadTabTextActive]}>
              {t.completedLoadsTitle} ({completedLoads.length})
            </Text>
          </Pressable>
        </View>

        {loadTab === 'active' ? (
          <>
        {nextLoad && (
          <View style={s.card}>
            <Text style={s.loadNumber}>
              Sıradaki yük: {nextLoad.load_number || 'Numara bekleniyor'}
            </Text>
            <Text style={s.fieldLabel}>Yükleme şehri</Text>
            <Text style={s.fieldValue}>{nextLoad.pickup_city || 'Belirtilmedi'}</Text>
            <Text style={s.fieldLabel}>Teslimat şehri</Text>
            <Text style={s.fieldValue}>{nextLoad.delivery_city || 'Belirtilmedi'}</Text>
            {!!nextLoad.cargo_type && (
              <>
                <Text style={s.fieldLabel}>Yük türü</Text>
                <Text style={s.fieldValue}>{nextLoad.cargo_type}</Text>
              </>
            )}
            {!!nextLoad.cargo_description && (
              <>
                <Text style={s.fieldLabel}>Yük açıklaması</Text>
                <Text style={s.fieldValue}>{nextLoad.cargo_description}</Text>
              </>
            )}
            {nextLoad.tonnage != null && (
              <>
                <Text style={s.fieldLabel}>Tonaj</Text>
                <Text style={s.fieldValue}>{nextLoad.tonnage} ton</Text>
              </>
            )}
            <Text style={s.infoText}>
              Mevcut yükünüzün teslimatı yönetici tarafından onaylanana kadar
              bu yük aktif hale gelmeyecek. Şimdilik bu yük için işlem yapamazsınız.
            </Text>
          </View>
        )}
        <View style={s.summary}>
          <Text style={s.summaryLabel}>{t.activeLoads}</Text>
          <Text style={s.summaryNumber}>{activeLoads.length}</Text>
        </View>

        {error ? (
          <View style={s.errorBox}>
            <Text style={s.errorText}>{t.loadError} {error}</Text>
            <Pressable style={s.retryButton} onPress={onRefresh}>
              <Text style={s.retryText}>{t.retry}</Text>
            </Pressable>
          </View>
        ) : activeLoads.length === 0 ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>{t.emptyLoads}</Text>
            <Text style={s.emptyText}>{t.emptyLoadsInfo}</Text>
          </View>
        ) : (
          activeLoads.map((load) => (
            <View key={load.id} style={[s.card, highlightedLoadId === load.id && s.highlightedCard]}>
              <View style={s.cardTop}>
                <Text style={s.loadNumber}>{t.loadNumber}: {load.load_number || t.numberWaiting}</Text>
                <Text style={s.status}>{statusNames[load.status] || load.status}</Text>
              </View>

              <Text style={s.fieldLabel}>{t.pickupAddress}</Text>
              <Text style={s.fieldValue}>{load.pickup_address || t.notSpecified}</Text>
              <Pressable
                style={s.addressCopyButton}
                onPress={() => copyAddress(t.pickupAddress, load.pickup_address, t)}
              >
                <Text style={s.addressCopyButtonText}>{t.copyAddress}</Text>
              </Pressable>

              <Text style={s.fieldLabel}>{t.deliveryAddress}</Text>
              <Text style={s.fieldValue}>{load.delivery_address || t.notSpecified}</Text>
              <Pressable
                style={s.addressCopyButton}
                onPress={() => copyAddress(t.deliveryAddress, load.delivery_address, t)}
              >
                <Text style={s.addressCopyButtonText}>{t.copyAddress}</Text>
              </Pressable>

              {(load.pickup_customs_location || load.delivery_customs_location || load.customs_location) ? (
                <>
                  {!!load.pickup_customs_location && <>
                    <Text style={s.fieldLabel}>{t.pickupCustoms}</Text>
                    <Text style={s.fieldValue}>{load.pickup_customs_location}</Text>
                    <Pressable
                      style={s.addressCopyButton}
                      onPress={() => copyAddress(t.pickupCustoms, load.pickup_customs_location, t)}
                    >
                      <Text style={s.addressCopyButtonText}>{t.copyPickupCustoms}</Text>
                    </Pressable>
                  </>}
                  {!!(load.delivery_customs_location || load.customs_location) && <>
                    <Text style={s.fieldLabel}>{t.deliveryCustoms}</Text>
                    <Text style={s.fieldValue}>{load.delivery_customs_location || load.customs_location}</Text>
                    <Pressable
                      style={s.addressCopyButton}
                      onPress={() => copyAddress(t.deliveryCustoms, load.delivery_customs_location || load.customs_location, t)}
                    >
                      <Text style={s.addressCopyButtonText}>{t.copyDeliveryCustoms}</Text>
                    </Pressable>
                  </>}
                </>
              ) : null}

              <View style={s.details}>
                <Text style={s.detail}>{t.cargo}: {load.cargo_type || t.notSpecified}</Text>
                <Text style={s.detail}>{t.tonnage}: {load.tonnage ?? t.notSpecified} ton</Text>
              </View>

              {load.cargo_description ? (
                <Text style={s.description}>{load.cargo_description}</Text>
              ) : null}

              <Text style={s.date}>
                {t.pickupDate}: {formatDateTime(load.pickup_at, language)}
              </Text>
              <Text style={s.date}>
                {t.deliveryDate}: {formatDateTime(load.delivery_at, language, false)}
              </Text>

              <View style={s.evidenceSection}>
                <Text style={s.evidenceTitle}>{t.documentsStatus}</Text>

                {['assigned', 'accepted', 'loading'].includes(load.status) ? (
                  <>
                    <Text style={s.evidenceSubtitle}>{t.loadingDocs}</Text>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'loading', 'loading_photo')}>
                      <Text style={s.uploadButtonText}>{t.cameraVehicle}</Text>
                    </Pressable>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'loading', 'delivery_note')}>
                      <Text style={s.uploadButtonText}>{t.uploadWaybill}</Text>
                    </Pressable>
                  </>
                ) : null}

                {load.status === 'in_transit' ? (
                  <>
                    <Text style={s.evidenceSubtitle}>{t.customsDocs}</Text>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'customs', 'packing_list')}>
                      <Text style={s.uploadButtonText}>{t.uploadPacking}</Text>
                    </Pressable>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'customs', 'customs_document')}>
                      <Text style={s.uploadButtonText}>{t.uploadCustomsMultiple}</Text>
                    </Pressable>
                  </>
                ) : null}

                {load.status === 'in_transit' &&
                  evidence.some(item => item.load_id === load.id && item.stage === 'customs' && item.evidence_type === 'packing_list' && item.review_status === 'approved') &&
                  evidence.some(item => item.load_id === load.id && item.stage === 'customs' && item.evidence_type === 'customs_document' && item.review_status === 'approved') &&
                  !evidence.some(item => item.load_id === load.id && item.stage === 'customs' && item.review_status === 'pending') ? (
                  <>
                    <Text style={s.evidenceSubtitle}>{t.deliveryDocs}</Text>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'delivery', 'unloading_photo')}>
                      <Text style={s.uploadButtonText}>{t.cameraUnload}</Text>
                    </Pressable>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'delivery', 'signed_cmr')}>
                      <Text style={s.uploadButtonText}>{t.uploadCmr}</Text>
                    </Pressable>
                    <Pressable disabled={uploading} style={s.uploadButton} onPress={() => takeEvidencePhoto(load, 'delivery', 'carrier_invoice')}>
                      <Text style={s.uploadButtonText}>{t.cameraInvoice}</Text>
                    </Pressable>
                  </>
                ) : null}

                {evidence.filter(item => item.load_id === load.id).map(item => (
                  <Text key={item.id} style={s.evidenceStatus}>
                    {item.evidence_type}: {item.review_status === 'approved' ? t.approved : item.review_status === 'rejected' ? `${t.rejected} – ${item.rejection_reason || t.reupload}` : t.awaitingApproval}
                  </Text>
                ))}
                {uploading ? <Text style={s.uploadingText}>{t.uploading}</Text> : null}
              </View>
            </View>
          ))
        )}


          </>
        ) : (
          <>
            <View style={s.summary}>
              <Text style={s.summaryLabel}>{t.completedLoads}</Text>
              <Text style={s.summaryNumber}>{completedLoads.length}</Text>
            </View>

            {completedLoads.length === 0 ? (
              <View style={s.empty}>
                <Text style={s.emptyTitle}>{t.emptyCompleted}</Text>
                <Text style={s.emptyText}>
                  {t.completedInfo}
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
                    {load.load_number || t.loadNumberWaiting}
                  </Text>
                  <Text style={s.historyStatus}>
                    {statusNames[load.status] || load.status}
                  </Text>
                </View>
                <Text style={s.historyRoute} numberOfLines={2}>
                  {load.pickup_address || t.notSpecified} → {load.delivery_address || t.notSpecified}
                </Text>
                <Text style={s.historyMeta}>
                  {t.deliveryLabel}: {formatDateTime(load.delivery_at, language, false)}
                </Text>
                <Text style={s.historyMeta}>{t.tapDetails}</Text>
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
                    <Text style={s.historyModalTitle}>{t.completedDetail}</Text>
                    <Text style={s.historyNumber}>
                      {selectedHistoryLoad?.load_number || t.loadNumber}
                    </Text>
                    <Text style={s.historyStatus}>
                      {selectedHistoryLoad ? statusNames[selectedHistoryLoad.status] || selectedHistoryLoad.status : ''}
                    </Text>

                    <Text style={s.fieldLabel}>{t.pickupAddress}</Text>
                    <Text style={s.fieldValue}>{selectedHistoryLoad?.pickup_address || 'Belirtilmedi'}</Text>

                    <Text style={s.fieldLabel}>{t.deliveryAddress}</Text>
                    <Text style={s.fieldValue}>{selectedHistoryLoad?.delivery_address || 'Belirtilmedi'}</Text>

                    {!!selectedHistoryLoad?.pickup_customs_location && <>
                      <Text style={s.fieldLabel}>{t.pickupCustoms}</Text>
                      <Text style={s.fieldValue}>{selectedHistoryLoad.pickup_customs_location}</Text>
                    </>}
                    {!!(selectedHistoryLoad?.delivery_customs_location || selectedHistoryLoad?.customs_location) && <>
                      <Text style={s.fieldLabel}>{t.deliveryCustoms}</Text>
                      <Text style={s.fieldValue}>{selectedHistoryLoad?.delivery_customs_location || selectedHistoryLoad?.customs_location}</Text>
                    </>}

                    <Text style={s.fieldLabel}>{t.loadInfo}</Text>
                    <Text style={s.fieldValue}>{selectedHistoryLoad?.cargo_type || 'Belirtilmedi'}</Text>
                    <Text style={s.fieldValue}>
                      {t.tonnage}: {selectedHistoryLoad?.tonnage ?? t.notSpecified} ton
                    </Text>
                    {selectedHistoryLoad?.cargo_description ? (
                      <Text style={s.fieldValue}>{selectedHistoryLoad.cargo_description}</Text>
                    ) : null}

                    <Text style={s.fieldLabel}>{t.dates}</Text>
                    <Text style={s.fieldValue}>
                      {t.loadingLabel}: {formatDateTime(selectedHistoryLoad?.pickup_at ?? null, language)}
                    </Text>
                    <Text style={s.fieldValue}>
                      {t.deliveryLabel}: {formatDateTime(selectedHistoryLoad?.delivery_at ?? null, language, false)}
                    </Text>

                    <Text style={s.fieldLabel}>{t.documentsStatus}</Text>
                    {selectedHistoryLoad && evidence.filter(item => item.load_id === selectedHistoryLoad.id).length > 0 ? (
                      evidence.filter(item => item.load_id === selectedHistoryLoad.id).map(item => (
                        <Text key={item.id} style={s.evidenceStatus}>
                          {item.evidence_type}: {item.review_status === 'approved' ? t.approved : item.review_status === 'rejected' ? `${t.rejected} – ${item.rejection_reason || t.reupload}` : t.awaitingApproval}
                        </Text>
                      ))
                    ) : (
                      <Text style={s.historyMeta}>{t.registeredDocsEmpty}</Text>
                    )}
                  </ScrollView>

                  <Pressable
                    style={s.historyCloseButton}
                    onPress={() => setSelectedHistoryLoad(null)}
                  >
                    <Text style={s.uploadButtonText}>{t.close}</Text>
                  </Pressable>
                </View>
              </View>
            </Modal>
          </>
        )}

        <Pressable style={s.refreshButton} onPress={onRefresh}>
          <Text style={s.refreshText}>{t.refreshLoads}</Text>
        </Pressable>
      </ScrollView>

      <PanelDrawer
        visible={drawerVisible}
        onClose={() => setDrawerVisible(false)}
        onAnnouncements={() => router.push('/carrier/announcements')}
        onLoyaltyProgram={() => router.push('/carrier/announcements')}
        onLoyaltyProgress={() => setShowLoyaltyDetails(true)}
      />

      <Modal
        visible={showLoyaltyDetails}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLoyaltyDetails(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.loyaltyModalCard}>
            <Text style={s.loyaltyTitle}>Sadakat İlerlemesi</Text>
            {loyaltyLoading ? (
              <ActivityIndicator color="#D9A441" />
            ) : !vehicleLoyalty ? (
              <Text style={s.loyaltyInfo}>Aktif araç sadakat bilgisi bulunamadı.</Text>
            ) : (
              <>
                <Text style={s.loyaltyCount}>
                  {vehicleLoyalty.plate_number} · {vehicleLoyalty.completed_load_count} / 20 tamamlanan taşıma
                </Text>
                <View style={s.loyaltyTrack}>
                  <View
                    style={[
                      s.loyaltyProgress,
                      { width: `${vehicleLoyalty.progress_count * 5}%` },
                    ]}
                  />
                </View>
                <Text style={vehicleLoyalty.is_eligible ? s.loyaltySuccess : s.loyaltyInfo}>
                  {vehicleLoyalty.is_eligible
                    ? 'Sadakat hedefi tamamlandı.'
                    : `Hedefe ulaşmak için ${20 - vehicleLoyalty.completed_load_count} taşıma kaldı.`}
                </Text>
              </>
            )}
            <Pressable
              style={s.historyCloseButton}
              onPress={() => setShowLoyaltyDetails(false)}
            >
              <Text style={s.uploadButtonText}>KAPAT</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  header: { backgroundColor: '#FFFFFF', paddingTop: 58, paddingBottom: 20, paddingHorizontal: 22, paddingLeft: 64, borderBottomWidth: 1, borderBottomColor: '#E8EDF2' },
  menuButton: {
    position: 'absolute',
    left: 16,
    top: 48,
    zIndex: 5,
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#F2F5F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuButtonText: { color: '#10243E', fontSize: 23, fontWeight: '900' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(10,24,42,0.55)', justifyContent: 'center', padding: 20 },
  loyaltyModalCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, gap: 14 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandLogo: { width: 34, height: 34 },
  brand: { color: '#10243E', fontSize: 22, fontWeight: '900', letterSpacing: 0.7 },
  heading: { color: '#10243E', fontSize: 19, fontWeight: '800', marginTop: 14 },
  subheading: { color: '#68768A', fontSize: 13, marginTop: 5 },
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
  infoText: { color: '#68768A', fontSize: 12, lineHeight: 18, marginTop: 12 },
  addressCopyButton: { backgroundColor: '#C89535', paddingVertical: 11, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center', alignSelf: 'flex-start', marginTop: 9 },
  addressCopyButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  details: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 16 },
  detail: { color: '#24364B', fontSize: 13, fontWeight: '700' },
  description: { color: '#68768A', fontSize: 13, marginTop: 12 },
  date: { color: '#68768A', fontSize: 12, marginTop: 14 },
  evidenceSection: { marginTop: 20, paddingTop: 15, borderTopWidth: 1, borderTopColor: '#E3E8EF' },
  evidenceTitle: { color: '#10243E', fontSize: 13, fontWeight: '900', marginBottom: 10 },
  evidenceSubtitle: { color: '#9A6A12', fontSize: 11, fontWeight: '900', marginTop: 10, marginBottom: 7 },
  uploadButton: { backgroundColor: '#EAF0F6', padding: 12, borderRadius: 9, alignItems: 'center', marginBottom: 8, borderWidth: 1, borderColor: '#DCE4ED' },
  uploadButtonText: { color: '#10243E', fontSize: 11, fontWeight: '800', textAlign: 'center' },
  evidenceStatus: { color: '#526174', fontSize: 12, marginTop: 7, lineHeight: 18 },
  uploadingText: { color: '#9A6A12', fontSize: 12, fontWeight: '800', marginTop: 8 },
  errorBox: { backgroundColor: '#FFF0F0', borderRadius: 12, padding: 16 },
  errorText: { color: '#A12B2B', fontSize: 13 },
  retryButton: { marginTop: 12, padding: 10, backgroundColor: '#EAF0F6', borderRadius: 8, alignItems: 'center' },
  retryText: { color: '#10243E', fontWeight: '800', fontSize: 12 },
  refreshButton: { backgroundColor: '#EAF0F6', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 8, borderWidth: 1, borderColor: '#DCE4ED' },
  refreshText: { color: '#10243E', fontSize: 13, fontWeight: '900' },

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
  loadTabActive: { backgroundColor: '#DCE6F0' },
  loadTabText: {
    color: '#526176',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  loadTabTextActive: { color: '#10243E' },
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
    backgroundColor: '#EAF0F6',
    padding: 14,
    borderRadius: 9,
    alignItems: 'center',
    marginTop: 14,
  },
});
