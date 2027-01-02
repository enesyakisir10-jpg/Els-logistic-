import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';
import { useLanguage } from '../../i18n/LanguageContext';

type FreightLoad = {
  freight_load_id: string;
  load_id: string | null;
  load_number: string;
  pickup_address: string;
  pickup_city: string;
  delivery_address: string;
  delivery_city: string;
  pickup_country: string;
  delivery_country: string;
  cargo_type: string | null;
  cargo_description: string | null;
  tonnage: number | null;
  pickup_at: string | null;
  delivery_at: string | null;
  carrier_offer_price: number;
  currency: string;
  freight_status: string;
  load_status: string | null;
  quickpay_enabled: boolean;
  quickpay_price: number | null;
  selected_payment_type: string | null;
  vehicle_type: string | null;
  required_capacity_tons: number | null;
  required_length_mm: number | null;
  required_width_mm: number | null;
  required_height_mm: number | null;
  required_pallet_capacity: number | null;
};

type Vehicle = {
  id: string;
  plate_number: string;
  brand: string | null;
  model: string | null;
  active_load_count: number;
};

type Driver = {
  profile_id: string;
  full_name: string | null;
  phone: string | null;
  active: boolean;
  is_available: boolean;
  active_load_count?: number;
  current_active_vehicle_id?: string | null;
};

const activeStatuses = ['assigned', 'accepted', 'loading', 'in_transit'];

export default function CarrierFreightScreen() {
  const router = useRouter();
  const { language } = useLanguage();
  const isEnglish = language === 'en';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [loads, setLoads] = useState<FreightLoad[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [selectedDrivers, setSelectedDrivers] = useState<Record<string, string>>({});
  const [selectedVehicles, setSelectedVehicles] = useState<Record<string, string>>({});
  const [paymentOptions, setPaymentOptions] = useState<Record<string, 'standard' | 'quickpay'>>({});
  const [processingId, setProcessingId] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadScreen = useCallback(async () => {
    setError('');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/' as never);
        return;
      }

      const profile = await getUserProfile(user.id);
      if (profile.role !== 'carrier' || !profile.company_id) {
        router.replace('/' as never);
        return;
      }

      const [freightResult, vehicleResult, driverResult, activeLoadsResult] =
        await Promise.all([
          supabase.rpc('get_my_lunaris_freight_loads'),
          supabase
            .from('vehicles')
            .select('id, plate_number, brand, model')
            .eq('company_id', profile.company_id)
            .eq('active', true)
            .order('created_at', { ascending: false }),
          supabase.rpc('get_my_company_drivers'),
          supabase
            .from('loads')
            .select('vehicle_id')
            .eq('carrier_company_id', profile.company_id)
            .in('status', activeStatuses)
            .not('vehicle_id', 'is', null),
        ]);

      if (freightResult.error) throw freightResult.error;
      if (vehicleResult.error) throw vehicleResult.error;
      if (driverResult.error) throw driverResult.error;
      if (activeLoadsResult.error) throw activeLoadsResult.error;

      const counts: Record<string, number> = {};
      (activeLoadsResult.data ?? []).forEach((load: { vehicle_id: string | null }) => {
        if (load.vehicle_id) {
          counts[load.vehicle_id] = (counts[load.vehicle_id] ?? 0) + 1;
        }
      });

      setLoads((freightResult.data ?? []) as FreightLoad[]);
      setVehicles((vehicleResult.data ?? []).map(vehicle => ({
        ...vehicle,
        active_load_count: counts[vehicle.id] ?? 0,
      })));
      setDrivers((driverResult.data ?? []) as Driver[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bilgiler yüklenemedi.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    void loadScreen();
  }, [loadScreen]);

  async function acceptLoad(load: FreightLoad) {
    const option = paymentOptions[load.freight_load_id] ?? 'standard';
    const price = option === 'quickpay'
      ? load.quickpay_price
      : load.carrier_offer_price;

    Alert.alert(
      isEnglish ? 'Accept freight load?' : 'Freight yükünü kabul et?',
      `${load.load_number}\n${Number(price).toLocaleString('tr-TR')} ${load.currency}\n\n${
        option === 'quickpay'
          ? (isEnglish ? 'QuickPay · Payment within 4 days' : 'QuickPay · 4 gün içinde ödeme')
          : (isEnglish ? 'Standard payment' : 'Standart ödeme')
      }`,
      [
        { text: isEnglish ? 'Cancel' : 'Vazgeç', style: 'cancel' },
        {
          text: isEnglish ? 'Accept' : 'Kabul et',
          onPress: () => void (async () => {
            setProcessingId(load.freight_load_id);
            setError('');
            const { error: acceptError } = await supabase.rpc(
              'accept_lunaris_freight_load',
              {
                p_freight_load_id: load.freight_load_id,
                p_payment_option: option,
              }
            );
            if (acceptError) {
              setError(acceptError.message);
              Alert.alert(
                isEnglish ? 'Could not accept' : 'Kabul edilemedi',
                acceptError.message
              );
            } else {
              Alert.alert(
                isEnglish ? 'Accepted' : 'Yük kabul edildi',
                isEnglish
                  ? 'The load is now reserved for your company. Assign a driver and vehicle.'
                  : 'Yük firmanız için ayrıldı. Şimdi sürücü ve araç atayın.'
              );
              await loadScreen();
              setExpandedId(load.freight_load_id);
            }
            setProcessingId('');
          })(),
        },
      ]
    );
  }

  async function assignDriverAndVehicle(load: FreightLoad) {
    const driverId = selectedDrivers[load.freight_load_id];
    const vehicleId = selectedVehicles[load.freight_load_id];

    if (!driverId || !vehicleId || !load.load_id) {
      Alert.alert(
        isEnglish ? 'Missing selection' : 'Eksik seçim',
        isEnglish ? 'Select a driver and vehicle.' : 'Sürücü ve araç seçin.'
      );
      return;
    }

    setProcessingId(load.freight_load_id);
    setError('');

    const { error: assignmentError } = await supabase.rpc(
      'assign_my_carrier_load_to_driver',
      {
        p_load_id: load.load_id,
        p_driver_profile_id: driverId,
        p_vehicle_id: vehicleId,
      }
    );

    if (assignmentError) {
      setError(assignmentError.message);
      Alert.alert(
        isEnglish ? 'Assignment failed' : 'Atama yapılamadı',
        assignmentError.message
      );
    } else {
      setSelectedDrivers(prev => {
        const next = { ...prev };
        delete next[load.freight_load_id];
        return next;
      });
      setSelectedVehicles(prev => {
        const next = { ...prev };
        delete next[load.freight_load_id];
        return next;
      });
      Alert.alert(
        isEnglish ? 'Assignment completed' : 'Atama tamamlandı',
        isEnglish
          ? 'Driver and vehicle assigned. Full delivery addresses are now available.'
          : 'Sürücü ve araç atandı. Tam yükleme ve teslimat adresleri artık açıldı.'
      );
      await loadScreen();
    }

    setProcessingId('');
  }

  function formatDate(value: string | null) {
    if (!value) return '—';
    return new Date(value).toLocaleString(isEnglish ? 'en-GB' : 'tr-TR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }

  function money(value: number | null, currency = 'EUR') {
    if (value === null || value === undefined) return '—';
    return `${Number(value).toLocaleString('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} ${currency}`;
  }

  function statusLabel(load: FreightLoad) {
    if (load.freight_status === 'published') {
      return isEnglish ? 'AVAILABLE' : 'YAYINDA';
    }
    if (load.freight_status === 'carrier_accepted') {
      return isEnglish ? 'ACCEPTED · ASSIGN DRIVER' : 'KABUL EDİLDİ · ATAMA BEKLİYOR';
    }
    if (load.freight_status === 'assigned') {
      return isEnglish ? 'ASSIGNED' : 'ATANDI';
    }
    if (load.freight_status === 'completed') {
      return isEnglish ? 'COMPLETED' : 'TAMAMLANDI';
    }
    return load.freight_status.toUpperCase();
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#D9A441" />
        <Text style={styles.muted}>{isEnglish ? 'Loading freight loads...' : 'Freight yükleri yükleniyor...'}</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>‹ {isEnglish ? 'BACK' : 'GERİ'}</Text>
        </Pressable>
        <Text style={styles.title}>LUNARIS FREIGHT</Text>
        <Text style={styles.subtitle}>
          {isEnglish
            ? 'Published loads and your accepted freight'
            : 'Yayınlanmış yükler ve kabul ettiğiniz taşımalar'}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadScreen();
            }}
            tintColor="#D9A441"
          />
        }
      >
        {!!error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {loads.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>
              {isEnglish ? 'No freight loads' : 'Henüz Freight yükü yok'}
            </Text>
            <Text style={styles.muted}>
              {isEnglish
                ? 'Published loads will appear here.'
                : 'Yayınlanan yükler burada görünecek.'}
            </Text>
          </View>
        ) : loads.map(load => {
          const isPublished = load.freight_status === 'published';
          const needsAssignment =
            load.freight_status === 'carrier_accepted' &&
            load.load_status !== 'assigned';
          const isAssigned =
            load.freight_status === 'assigned' ||
            load.freight_status === 'completed';
          const expanded = expandedId === load.freight_load_id;
          const availableDrivers = drivers.filter(
            driver => driver.active && driver.is_available
          );
          const selectedDriver = availableDrivers.find(
            driver => driver.profile_id === selectedDrivers[load.freight_load_id]
          );
          const selectableVehicles = !selectedDriver
            ? []
            : selectedDriver.active_load_count === 1
              ? vehicles.filter(
                  vehicle => vehicle.id === selectedDriver.current_active_vehicle_id
                )
              : selectedDriver.active_load_count === 0
                ? vehicles.filter(vehicle => vehicle.active_load_count === 0)
                : [];

          const selectedPayment = paymentOptions[load.freight_load_id] ?? 'standard';

          return (
            <View key={load.freight_load_id} style={styles.card}>
              <Pressable
                onPress={() => setExpandedId(expanded ? null : load.freight_load_id)}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.loadNumber}>{load.load_number}</Text>
                  <Text style={[
                    styles.status,
                    isPublished ? styles.availableStatus : styles.acceptedStatus,
                  ]}>
                    {statusLabel(load)}
                  </Text>
                </View>
                <Text style={styles.route}>
                  {load.pickup_city}, {load.pickup_country}
                  {'  →  '}
                  {load.delivery_city}, {load.delivery_country}
                </Text>
                <Text style={styles.price}>
                  {money(load.carrier_offer_price, load.currency)}
                </Text>
                <Text style={styles.muted}>
                  {isEnglish ? 'Tap for details' : 'Detaylar için dokunun'} {expanded ? '▲' : '▼'}
                </Text>
              </Pressable>

              {expanded && (
                <View style={styles.details}>
                  <View style={styles.line} />
                  <Text style={styles.label}>{isEnglish ? 'Cargo' : 'Yük bilgisi'}</Text>
                  <Text style={styles.value}>
                    {[load.cargo_type, load.cargo_description].filter(Boolean).join(' · ') || '—'}
                  </Text>
                  <Text style={styles.value}>
                    {isEnglish ? 'Tonnage' : 'Tonaj'}: {load.tonnage ?? '—'} t
                  </Text>
                  {(load.vehicle_type ||
                    load.required_capacity_tons !== null ||
                    load.required_length_mm !== null ||
                    load.required_width_mm !== null ||
                    load.required_height_mm !== null ||
                    load.required_pallet_capacity !== null) && (
                    <>
                      <Text style={styles.label}>{isEnglish ? 'Vehicle requirements' : 'Araç gereksinimleri'}</Text>
                      {load.vehicle_type ? (
                        <Text style={styles.value}>{isEnglish ? 'Vehicle type' : 'Araç tipi'}: {load.vehicle_type}</Text>
                      ) : null}
                      {load.required_capacity_tons !== null ? (
                        <Text style={styles.value}>{isEnglish ? 'Required capacity' : 'Gerekli kapasite'}: {load.required_capacity_tons} t</Text>
                      ) : null}
                      {(load.required_length_mm !== null || load.required_width_mm !== null || load.required_height_mm !== null) ? (
                        <Text style={styles.value}>
                          {isEnglish ? 'Dimensions (L × W × H)' : 'Ölçüler (U × G × Y)'}: {load.required_length_mm ?? '—'} × {load.required_width_mm ?? '—'} × {load.required_height_mm ?? '—'} mm
                        </Text>
                      ) : null}
                      {load.required_pallet_capacity !== null ? (
                        <Text style={styles.value}>{isEnglish ? 'Pallet capacity' : 'Palet kapasitesi'}: {load.required_pallet_capacity}</Text>
                      ) : null}
                    </>
                  )}

                  <Text style={styles.label}>{isEnglish ? 'Pickup date' : 'Yükleme tarihi'}</Text>
                  <Text style={styles.value}>{formatDate(load.pickup_at)}</Text>
                  <Text style={styles.label}>{isEnglish ? 'Delivery date' : 'Teslim tarihi'}</Text>
                  <Text style={styles.value}>{formatDate(load.delivery_at)}</Text>

                  {isAssigned && (
                    <>
                      <Text style={styles.label}>{isEnglish ? 'Pickup address' : 'Yükleme adresi'}</Text>
                      <Text style={styles.value}>{load.pickup_address}</Text>
                      <Text style={styles.label}>{isEnglish ? 'Delivery address' : 'Teslimat adresi'}</Text>
                      <Text style={styles.value}>{load.delivery_address}</Text>
                    </>
                  )}

                  {isPublished && (
                    <>
                      <Text style={styles.label}>{isEnglish ? 'Payment option' : 'Ödeme tercihi'}</Text>
                      <Pressable
                        onPress={() => setPaymentOptions(prev => ({
                          ...prev,
                          [load.freight_load_id]: 'standard',
                        }))}
                        style={[
                          styles.option,
                          selectedPayment === 'standard' && styles.optionSelected,
                        ]}
                      >
                        <Text style={styles.optionText}>
                          {selectedPayment === 'standard' ? '✓ ' : ''}
                          {isEnglish ? 'Standard' : 'Standart'} · {money(load.carrier_offer_price, load.currency)}
                        </Text>
                      </Pressable>

                      {load.quickpay_enabled && load.quickpay_price !== null && (
                        <Pressable
                          onPress={() => setPaymentOptions(prev => ({
                            ...prev,
                            [load.freight_load_id]: 'quickpay',
                          }))}
                          style={[
                            styles.option,
                            selectedPayment === 'quickpay' && styles.optionSelected,
                          ]}
                        >
                          <Text style={styles.optionText}>
                            {selectedPayment === 'quickpay' ? '✓ ' : ''}
                            QuickPay · {money(load.quickpay_price, load.currency)} · {isEnglish ? 'Paid within 4 days' : '4 gün içinde ödeme'}
                          </Text>
                        </Pressable>
                      )}

                      <Pressable
                        disabled={processingId === load.freight_load_id}
                        onPress={() => void acceptLoad(load)}
                        style={[styles.primaryButton, processingId === load.freight_load_id && styles.disabled]}
                      >
                        {processingId === load.freight_load_id
                          ? <ActivityIndicator color="#FFFFFF" />
                          : <Text style={styles.primaryText}>
                              {isEnglish ? 'ACCEPT LOAD' : 'YÜKÜ KABUL ET'}
                            </Text>}
                      </Pressable>
                      <Text style={styles.warning}>
                        {isEnglish
                          ? 'Only your company can accept this load after confirmation. Other carriers will no longer see it.'
                          : 'Onaylandığında yük firmanıza ayrılır; diğer taşıyıcılar artık bu yükü göremez.'}
                      </Text>
                    </>
                  )}

                  {needsAssignment && (
                    <>
                      <Text style={styles.assignmentTitle}>
                        {isEnglish ? 'Assign driver and vehicle' : 'Sürücü ve araç atayın'}
                      </Text>
                      <Text style={styles.muted}>
                        {isEnglish
                          ? 'Full addresses become available after successful assignment.'
                          : 'Tam adresler başarılı atamadan sonra açılır.'}
                      </Text>

                      <Text style={styles.label}>{isEnglish ? 'Available drivers' : 'Müsait sürücüler'}</Text>
                      {availableDrivers.length === 0 ? (
                        <Text style={styles.warning}>
                          {isEnglish ? 'No available active drivers.' : 'Müsait aktif sürücü bulunamadı.'}
                        </Text>
                      ) : availableDrivers.map(driver => (
                        <Pressable
                          key={driver.profile_id}
                          onPress={() => {
                            setSelectedDrivers(prev => ({
                              ...prev,
                              [load.freight_load_id]: driver.profile_id,
                            }));
                            setSelectedVehicles(prev => {
                              const next = { ...prev };
                              delete next[load.freight_load_id];
                              return next;
                            });
                          }}
                          style={[
                            styles.option,
                            selectedDrivers[load.freight_load_id] === driver.profile_id && styles.optionSelected,
                          ]}
                        >
                          <Text style={styles.optionText}>
                            {selectedDrivers[load.freight_load_id] === driver.profile_id ? '✓ ' : ''}
                            {driver.full_name || (isEnglish ? 'Unnamed driver' : 'İsimsiz sürücü')}
                            {driver.phone ? ` · ${driver.phone}` : ''}
                          </Text>
                        </Pressable>
                      ))}

                      <Text style={styles.label}>{isEnglish ? 'Available vehicles' : 'Uygun araçlar'}</Text>
                      {!selectedDriver ? (
                        <Text style={styles.muted}>
                          {isEnglish ? 'Select a driver first.' : 'Önce sürücü seçin.'}
                        </Text>
                      ) : selectableVehicles.length === 0 ? (
                        <Text style={styles.warning}>
                          {isEnglish
                            ? 'No suitable vehicle is available for this driver.'
                            : 'Bu sürücü için uygun araç bulunamadı.'}
                        </Text>
                      ) : (
                        <>
                          {selectedDriver.active_load_count === 1 && (
                            <Text style={styles.warning}>
                              {isEnglish
                                ? 'This load will be preassigned after the current delivery.'
                                : 'Bu yük mevcut teslimat tamamlanınca sıradaki yük olarak atanacak.'}
                            </Text>
                          )}
                          {selectableVehicles.map(vehicle => (
                            <Pressable
                              key={vehicle.id}
                              onPress={() => setSelectedVehicles(prev => ({
                                ...prev,
                                [load.freight_load_id]: vehicle.id,
                              }))}
                              style={[
                                styles.option,
                                selectedVehicles[load.freight_load_id] === vehicle.id && styles.optionSelected,
                              ]}
                            >
                              <Text style={styles.optionText}>
                                {selectedVehicles[load.freight_load_id] === vehicle.id ? '✓ ' : ''}
                                {vehicle.plate_number}
                                {vehicle.brand || vehicle.model
                                  ? ` · ${[vehicle.brand, vehicle.model].filter(Boolean).join(' ')}`
                                  : ''}
                                {' · Aktif yük: '}{vehicle.active_load_count}/2
                              </Text>
                            </Pressable>
                          ))}
                        </>
                      )}

                      <Pressable
                        disabled={
                          processingId === load.freight_load_id ||
                          !selectedDrivers[load.freight_load_id] ||
                          !selectedVehicles[load.freight_load_id] ||
                          selectableVehicles.length === 0
                        }
                        onPress={() => void assignDriverAndVehicle(load)}
                        style={[
                          styles.primaryButton,
                          (
                            processingId === load.freight_load_id ||
                            !selectedDrivers[load.freight_load_id] ||
                            !selectedVehicles[load.freight_load_id] ||
                            selectableVehicles.length === 0
                          ) && styles.disabled,
                        ]}
                      >
                        {processingId === load.freight_load_id
                          ? <ActivityIndicator color="#FFFFFF" />
                          : <Text style={styles.primaryText}>
                              {isEnglish ? 'ASSIGN DRIVER & VEHICLE' : 'SÜRÜCÜ VE ARAÇ ATA'}
                            </Text>}
                      </Pressable>
                    </>
                  )}

                  {isAssigned && (
                    <Text style={styles.success}>
                      {isEnglish
                        ? 'Driver/vehicle assignment completed. Continue with the existing load operations.'
                        : 'Sürücü/araç ataması tamamlandı. Mevcut yük operasyonları üzerinden devam edin.'}
                    </Text>
                  )}
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F3F5F8' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F3F5F8' },
  header: { backgroundColor: '#10243E', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 22 },
  back: { color: '#D9A441', fontWeight: '800', marginBottom: 16 },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: 1 },
  subtitle: { color: '#C5CED9', marginTop: 6, fontSize: 13 },
  content: { padding: 15, paddingBottom: 40 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 13, padding: 15, marginBottom: 13, borderWidth: 1, borderColor: '#E2E6EC' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  loadNumber: { color: '#10243E', fontSize: 16, fontWeight: '900' },
  status: { fontSize: 10, fontWeight: '900', overflow: 'hidden' },
  availableStatus: { color: '#16734A' },
  acceptedStatus: { color: '#A36B12' },
  route: { color: '#26384D', fontSize: 14, fontWeight: '700', marginTop: 13 },
  price: { color: '#10243E', fontSize: 20, fontWeight: '900', marginTop: 10 },
  muted: { color: '#7A8797', fontSize: 12, marginTop: 7 },
  details: { marginTop: 14 },
  line: { height: 1, backgroundColor: '#E7EAF0', marginBottom: 13 },
  label: { color: '#7A8797', fontSize: 11, fontWeight: '800', marginTop: 13, marginBottom: 5 },
  value: { color: '#26384D', fontSize: 13, lineHeight: 19 },
  option: { padding: 12, borderRadius: 9, borderWidth: 1, borderColor: '#D9DEE7', marginTop: 7, backgroundColor: '#FFFFFF' },
  optionSelected: { borderColor: '#D9A441', backgroundColor: '#FFF9EC' },
  optionText: { color: '#26384D', fontSize: 13, fontWeight: '700' },
  primaryButton: { marginTop: 16, padding: 15, borderRadius: 9, alignItems: 'center', backgroundColor: '#10243E' },
  primaryText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
  disabled: { opacity: 0.45 },
  warning: { color: '#A36B12', fontSize: 12, marginTop: 9, lineHeight: 18 },
  success: { color: '#16734A', fontSize: 13, fontWeight: '700', marginTop: 14 },
  assignmentTitle: { color: '#10243E', fontSize: 15, fontWeight: '900', marginTop: 18 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 25, alignItems: 'center' },
  emptyTitle: { color: '#10243E', fontSize: 16, fontWeight: '900' },
  errorBox: { backgroundColor: '#FCEBEC', borderRadius: 9, padding: 12, marginBottom: 12 },
  errorText: { color: '#A1262D', fontSize: 12 },
});
