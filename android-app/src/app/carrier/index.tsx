import { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Pressable,
  RefreshControl,
  Alert,
  Modal,
  TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';
import * as Notifications from 'expo-notifications';

type CompanyVehicle = {
  id: string;
  plate_number: string;
  trailer_plate: string | null;
  brand: string | null;
  model: string | null;
  capacity_tons: number | null;
  registration_serial?: string | null;
  manufacture_year?: number | null;
};

type VehicleLoyalty = {
  vehicle_id: string;
  plate_number: string;
  completed_load_count: number;
  progress_count: number;
  is_eligible: boolean;
};

type CompanyDriver = {
  profile_id: string;
  full_name: string | null;
  phone: string | null;
  active: boolean;
  is_available: boolean;
  vehicle_id: string | null;
  plate_number: string | null;
  brand: string | null;
  model: string | null;
  capacity_tons: number | null;
};

type Offer = {
  load_id: string;
  load_number: string;
  pickup_address: string;
  delivery_address: string;
  cargo_type: string | null;
  cargo_description: string | null;
  tonnage: number | null;
  pickup_at: string | null;
  delivery_at: string | null;
  customs_location: string | null;
  pickup_customs_location: string | null;
  delivery_customs_location: string | null;
  agreed_price: number;
  currency: string;
  offer_status: string;
  response_deadline: string | null;
  created_at: string;
};

type CompletedCarrierLoad = {
  load_id: string;
  load_number: string;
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
  agreed_price: number;
  currency: string;
  status: string;
  created_at: string;
};

export default function CarrierScreen() {
  const router = useRouter();

  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [completedLoads, setCompletedLoads] = useState<CompletedCarrierLoad[]>([]);
  const [loadTab, setLoadTab] = useState<'active' | 'history'>('active');
  const [selectedHistoryLoad, setSelectedHistoryLoad] = useState<CompletedCarrierLoad | null>(null);
  const [highlightedLoadId, setHighlightedLoadId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submittingId, setSubmittingId] = useState('');
  const [rejectingOffer, setRejectingOffer] = useState<Offer | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [companyVehicles, setCompanyVehicles] = useState<CompanyVehicle[]>([]);
  const [vehicleLoyalty, setVehicleLoyalty] = useState<VehicleLoyalty[]>([]);
  const [loyaltyLoading, setLoyaltyLoading] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [companyDrivers, setCompanyDrivers] = useState<CompanyDriver[]>([]);
  const [driversLoading, setDriversLoading] = useState(false);
  const [assigningDriverId, setAssigningDriverId] = useState<string | null>(null);
  const [selectedLoadDrivers, setSelectedLoadDrivers] = useState<Record<string, string>>({});
  const [selectedLoadVehicles, setSelectedLoadVehicles] = useState<Record<string, string>>({});

  const [driverName, setDriverName] = useState('');
const [driverEmail, setDriverEmail] = useState('');
const [driverPhone, setDriverPhone] = useState('');
const [driverInviteLoading, setDriverInviteLoading] = useState(false);
const [driverInviteToken, setDriverInviteToken] = useState('');
  const [vehicleFormVisible, setVehicleFormVisible] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vehicleSaving, setVehicleSaving] = useState(false);
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [vehicleTrailerPlate, setVehicleTrailerPlate] = useState('');
  const [vehicleBrand, setVehicleBrand] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleSerial, setVehicleSerial] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleCapacity, setVehicleCapacity] = useState('');

  async function loadCompanyVehicles(companyId: string | null) {
    if (!companyId) return;

    const { data, error: vehicleError } = await supabase
      .from('vehicles')
      .select('id, plate_number, trailer_plate, brand, model, capacity_tons, registration_serial, manufacture_year')
      .eq('company_id', companyId)
      .eq('active', true)
      .order('created_at', { ascending: false });

    if (vehicleError) {
      setError('Firma araçları yüklenemedi: ' + vehicleError.message);
      return;
    }

    const vehicles = (data || []) as CompanyVehicle[];
    setCompanyVehicles(vehicles);

    if (vehicles.length === 1) {
      setSelectedVehicleId(vehicles[0].id);
    }
  }

  async function loadVehicleLoyalty() {
    setLoyaltyLoading(true);

    const { data, error: loyaltyError } = await supabase.rpc(
      'get_my_vehicle_loyalty'
    );

    if (loyaltyError) {
      setError('Sadakat bilgileri yüklenemedi: ' + loyaltyError.message);
    } else {
      setVehicleLoyalty((data || []) as VehicleLoyalty[]);
    }

    setLoyaltyLoading(false);
  }

  async function loadCompanyDrivers() {
    setDriversLoading(true);

    const { data, error: driversError } = await supabase.rpc(
      'get_my_company_drivers'
    );

    if (driversError) {
      setError('Sürücü listesi yüklenemedi: ' + driversError.message);
    } else {
      setCompanyDrivers((data || []) as CompanyDriver[]);
    }

    setDriversLoading(false);
  }

  async function assignVehicleToDriver(
    driver: CompanyDriver,
    vehicleId: string | null
  ) {
    setAssigningDriverId(driver.profile_id);
    setError('');
    setNotice('');

    const { data, error: assignmentError } = await supabase.rpc(
      'assign_my_company_driver_vehicle',
      {
        p_driver_profile_id: driver.profile_id,
        p_vehicle_id: vehicleId,
      }
    );

    if (assignmentError) {
      setError('Araç ataması yapılamadı: ' + assignmentError.message);
    } else if (data?.success) {
      setNotice(
        vehicleId
          ? 'Araç sürücüye başarıyla atandı.'
          : 'Sürücünün araç ataması kaldırıldı.'
      );
      await loadCompanyDrivers();
    } else {
      setError('Araç atama işlemi doğrulanamadı.');
    }

    setAssigningDriverId(null);
  }

  async function assignDriverAndVehicle(loadId: string, loadNumber: string) {
    const driverProfileId = selectedLoadDrivers[loadId];
    const vehicleId = selectedLoadVehicles[loadId];

    if (!driverProfileId || !vehicleId) {
      Alert.alert('Eksik seçim', 'Bir sürücü ve araç seçmelisiniz.');
      return;
    }

    setAssigningDriverId(loadId);
    setError('');
    setNotice('');

    const { error: assignmentError } = await supabase.rpc(
      'assign_my_carrier_load_to_driver',
      {
        p_load_id: loadId,
        p_driver_profile_id: driverProfileId,
        p_vehicle_id: vehicleId,
      }
    );

    if (assignmentError) {
      setError('Sürücü ve araç atanamadı: ' + assignmentError.message);
    } else {
      setNotice(`${loadNumber} numaralı yüke sürücü ve araç atandı.`);
      setSelectedLoadDrivers(prev => {
        const next = { ...prev };
        delete next[loadId];
        return next;
      });
      setSelectedLoadVehicles(prev => {
        const next = { ...prev };
        delete next[loadId];
        return next;
      });
      await Promise.all([loadOffers(), loadCompanyDrivers()]);
    }

    setAssigningDriverId(null);
  }

  async function loadOffers() {
    setLoading(true);
    setError('');

    const [offersResult, historyResult] = await Promise.all([
      supabase.rpc('get_carrier_load_offers_v2'),
      supabase.rpc('get_my_carrier_completed_loads_v2'),
    ]);

    if (offersResult.error) {
      setError('Teklifler yüklenemedi: ' + offersResult.error.message);
    } else {
      setOffers((offersResult.data || []) as Offer[]);
    }

    if (historyResult.error) {
      setError(previous =>
        (previous ? previous + '\\n' : '') +
        'Tamamlanan yük geçmişi yüklenemedi: ' + historyResult.error.message
      );
    } else {
      setCompletedLoads((historyResult.data || []) as CompletedCarrierLoad[]);
    }

    setLoading(false);
  }

  useEffect(() => {
    let active = true;

    const handleNotification = (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data as {
        screen?: string;
        loadId?: string;
      };

      if (data?.screen !== 'carrier' || typeof data.loadId !== 'string') return;

      setHighlightedLoadId(data.loadId);
      void loadOffers();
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
  }, []);

  useEffect(() => {
    let active = true;

    async function verifyAccount() {
      try {
        const { data: { user } } = await supabase.auth.getUser();

        if (!user) {
          router.replace('/' as never);
          return;
        }

        const profile = await getUserProfile(user.id);

        if (profile.role !== 'carrier') {
          await supabase.auth.signOut();
          router.replace('/' as never);
          return;
        }

        if (active) {
          await loadCompanyVehicles(profile.company_id);
          await loadVehicleLoyalty();
          await loadCompanyDrivers();
          await loadOffers();
        }
      } catch {
        await supabase.auth.signOut();
        router.replace('/' as never);
      } finally {
        if (active) setChecking(false);
      }
    }

    void verifyAccount();

    return () => {
      active = false;
    };
  }, []);

  async function respondToOffer(
    offer: Offer,
    accept: boolean,
    reason: string | null = null
  ) {
    setSubmittingId(offer.load_id);
    setError('');
    setNotice('');

    const { error: rpcError } = await supabase.rpc(
      'respond_to_carrier_offer',
      {
        p_load_id: offer.load_id,
        p_accept: accept,
        p_rejection_reason: reason,
      }
    );

    if (rpcError) {
      setError('İşlem gerçekleştirilemedi: ' + rpcError.message);
    } else {
      setNotice(
        accept
          ? `${offer.load_number} numaralı yük kabul edildi.`
          : `${offer.load_number} numaralı yük reddedildi.`
      );

      setRejectingOffer(null);
      setRejectionReason('');
      await loadOffers();
    }

    setSubmittingId('');
  }

  function confirmAccept(offer: Offer) {
    Alert.alert(
      'Yük teklifini kabul et',
      `${offer.load_number} numaralı yükü ${offer.agreed_price} ${offer.currency} fiyatla kabul etmek istiyor musunuz?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Kabul et',
          onPress: () => {
            void respondToOffer(offer, true);
          },
        },
      ]
    );
  }

  function submitRejection() {
    if (!rejectingOffer) return;

    if (rejectionReason.trim().length < 3) {
      Alert.alert('Eksik bilgi', 'Lütfen en az 3 karakterlik ret nedeni yazın.');
      return;
    }

    void respondToOffer(
      rejectingOffer,
      false,
      rejectionReason.trim()
    );
  }

  async function createDriverInvite() {
    if (
      driverName.trim().length < 2 ||
      !driverEmail.includes('@')
    ) {
      Alert.alert('Eksik bilgi', 'Sürücü adı ve geçerli e-posta adresi gerekli.');
      return;
    }

    setDriverInviteLoading(true);
    setError('');
    setNotice('');
    setDriverInviteToken('');

    const { data, error: rpcError } = await supabase.rpc(
      'create_driver_invitation',
      {
        p_email: driverEmail.trim().toLowerCase(),
        p_full_name: driverName.trim(),
        p_phone: driverPhone.trim() || null,
        p_vehicle_id: selectedVehicleId || null,
      }
    );

    setDriverInviteLoading(false);

    if (rpcError) {
      setError('Davet oluşturulamadı: ' + rpcError.message);
      return;
    }

    const invitation = Array.isArray(data) ? data[0] : data;

    if (!invitation?.invitation_token) {
      setError('Davet oluşturuldu ancak davet kodu alınamadı.');
      return;
    }

    setDriverInviteToken(invitation.invitation_token);
    setNotice('Sürücü daveti oluşturuldu. Kodu sürücüyle paylaşın.');
    await loadCompanyDrivers();
  }

  function startEditVehicle(vehicle: CompanyVehicle) {
    setEditingVehicleId(vehicle.id);
    setVehiclePlate(vehicle.plate_number);
    setVehicleTrailerPlate(vehicle.trailer_plate || '');
    setVehicleBrand(vehicle.brand || '');
    setVehicleModel(vehicle.model || '');
    setVehicleSerial(vehicle.registration_serial || '');
    setVehicleYear(vehicle.manufacture_year?.toString() || '');
    setVehicleCapacity(vehicle.capacity_tons?.toString() || '');
    setVehicleFormVisible(true);
  }

  function confirmDeactivateVehicle(vehicle: CompanyVehicle) {
    Alert.alert(
      'Aracı pasifleştir',
      `${vehicle.plate_number} plakalı araç pasifleştirilecek. Geçmiş taşıma kayıtları korunacaktır.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Pasifleştir',
          style: 'destructive',
          onPress: () => void deactivateCompanyVehicle(vehicle),
        },
      ]
    );
  }

  async function deactivateCompanyVehicle(vehicle: CompanyVehicle) {
    setVehicleSaving(true);
    setError('');
    setNotice('');

    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      setVehicleSaving(false);
      setError('Oturum bulunamadı. Yeniden giriş yapın.');
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('company_id, role, active')
      .eq('id', user.id)
      .single();

    if (profileError || !profile?.company_id || profile.role !== 'carrier' || !profile.active) {
      setVehicleSaving(false);
      setError('Aktif taşıyıcı firma bilgisi doğrulanamadı.');
      return;
    }

    const { error: updateError } = await supabase
      .from('vehicles')
      .update({ active: false })
      .eq('id', vehicle.id)
      .eq('company_id', profile.company_id)
      .is('assigned_driver_id', null);

    setVehicleSaving(false);

    if (updateError) {
      setError('Araç pasifleştirilemedi: ' + updateError.message);
      return;
    }

    if (selectedVehicleId === vehicle.id) {
      setSelectedVehicleId('');
    }

    setNotice('Araç pasifleştirildi.');
    await loadCompanyVehicles(profile.company_id);
  }

  async function createCompanyVehicle() {
    const plate = vehiclePlate.trim().toUpperCase();
    const capacity = Number(vehicleCapacity.replace(',', '.'));
    const year = Number(vehicleYear);

    if (!plate) {
      Alert.alert('Eksik bilgi', 'Araç plakası zorunludur.');
      return;
    }

    if (!vehicleCapacity || !Number.isFinite(capacity) || capacity <= 0) {
      Alert.alert('Hatalı bilgi', 'Geçerli bir tonaj girin.');
      return;
    }

    if (vehicleYear && (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear())) {
      Alert.alert('Hatalı bilgi', 'Geçerli bir üretim yılı girin.');
      return;
    }

    setVehicleSaving(true);
    setError('');
    setNotice('');

    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      setVehicleSaving(false);
      setError('Oturum bulunamadı. Yeniden giriş yapın.');
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('company_id, role, active')
      .eq('id', user.id)
      .single();

    if (profileError || !profile?.company_id || profile.role !== 'carrier' || !profile.active) {
      setVehicleSaving(false);
      setError('Aktif taşıyıcı firma bilgisi doğrulanamadı.');
      return;
    }

    const vehicleData = {
      plate_number: plate,
      trailer_plate: vehicleTrailerPlate.trim().toUpperCase() || null,
      brand: vehicleBrand.trim() || null,
      model: vehicleModel.trim() || null,
      registration_serial: vehicleSerial.trim() || null,
      manufacture_year: vehicleYear ? year : null,
      capacity_tons: capacity,
    };

    const { error: saveError } = editingVehicleId
      ? await supabase
          .from('vehicles')
          .update(vehicleData)
          .eq('id', editingVehicleId)
          .eq('company_id', profile.company_id)
      : await supabase
          .from('vehicles')
          .insert({
            ...vehicleData,
            company_id: profile.company_id,
            active: true,
          });

    setVehicleSaving(false);

    if (saveError) {
      setError('Araç kaydedilemedi: ' + saveError.message);
      return;
    }

    const wasEditing = editingVehicleId !== null;
    setEditingVehicleId(null);
    setVehiclePlate('');
    setVehicleTrailerPlate('');
    setVehicleBrand('');
    setVehicleModel('');
    setVehicleSerial('');
    setVehicleYear('');
    setVehicleCapacity('');
    setVehicleFormVisible(false);
    setNotice(wasEditing ? 'Araç bilgileri güncellendi.' : 'Araç başarıyla eklendi.');
    await loadCompanyVehicles(profile.company_id);
  }

  if (checking) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color="#D9A441" />
      </View>
    );
  }

  const pendingOffers = offers.filter(
    item => item.offer_status === 'pending'
  );

  const acceptedOffers = offers.filter(
    item => item.offer_status === 'accepted'
  );

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Text style={s.brand}>LUNARIS GROUP</Text>
        <Text style={s.headerTitle}>TAŞIYICI FİRMA PANELİ</Text>
        <Text style={s.headerSub}>ELS LOGISTICS OPERASYON SİSTEMİ</Text>
      </View>

      <ScrollView
        style={s.content}
        contentContainerStyle={s.contentInner}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => { void loadOffers(); void loadVehicleLoyalty(); }}
            tintColor="#D9A441"
          />
        }
      >
        <View style={s.summaryRow}>
          <View style={s.summaryCard}>
            <Text style={s.summaryNumber}>{pendingOffers.length}</Text>
            <Text style={s.summaryLabel}>Bekleyen teklifler</Text>
          </View>

          <View style={s.summaryCard}>
            <Text style={s.summaryNumber}>{acceptedOffers.length}</Text>
            <Text style={s.summaryLabel}>Kabul edilenler</Text>
          </View>
        </View>

<View style={s.offerCard}>
  <View style={s.sectionHeader}>
    <Text style={s.sectionTitle}>FİRMA ARAÇLARIM</Text>
    <Pressable onPress={() => {
      setVehicleFormVisible(!vehicleFormVisible);
      setEditingVehicleId(null);
      setVehiclePlate('');
      setVehicleTrailerPlate('');
      setVehicleBrand('');
      setVehicleModel('');
      setVehicleSerial('');
      setVehicleYear('');
      setVehicleCapacity('');
    }}>
      <Text style={s.refreshText}>
        {vehicleFormVisible ? 'Vazgeç' : '+ ARAÇ EKLE'}
      </Text>
    </Pressable>
  </View>

  {vehicleFormVisible && (
    <View>
      <TextInput value={vehiclePlate} onChangeText={setVehiclePlate} placeholder="Araç plakası *" autoCapitalize="characters" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleTrailerPlate} onChangeText={setVehicleTrailerPlate} placeholder="Dorse plakası" autoCapitalize="characters" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleBrand} onChangeText={setVehicleBrand} placeholder="Marka" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleModel} onChangeText={setVehicleModel} placeholder="Model" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleSerial} onChangeText={setVehicleSerial} placeholder="Ruhsat seri numarası" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleYear} onChangeText={setVehicleYear} placeholder="Üretim yılı" keyboardType="number-pad" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleCapacity} onChangeText={setVehicleCapacity} placeholder="Taşıma kapasitesi (ton) *" keyboardType="decimal-pad" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <Pressable style={s.acceptButton} disabled={vehicleSaving} onPress={() => void createCompanyVehicle()}>
        {vehicleSaving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.buttonText}>{editingVehicleId ? 'ARACI GÜNCELLE' : 'ARACI KAYDET'}</Text>}
      </Pressable>
    </View>
  )}

  {companyVehicles.length === 0 ? (
    <Text style={s.emptyText}>Henüz aktif aracınız bulunmuyor.</Text>
  ) : (
    companyVehicles.map(vehicle => (
      <View key={vehicle.id} style={s.driverCard}>
        <Text style={s.vehicleOptionText}>{vehicle.plate_number}</Text>
        <Text style={s.detail}>{vehicle.brand || ''} {vehicle.model || ''}</Text>
        <Text style={s.detail}>Kapasite: {vehicle.capacity_tons ?? '-'} ton</Text>
        {!!vehicle.trailer_plate && <Text style={s.detail}>Dorse: {vehicle.trailer_plate}</Text>}

        {loyaltyLoading ? (
          <ActivityIndicator color="#D9A441" />
        ) : (() => {
          const loyalty = vehicleLoyalty.find(
            item => item.vehicle_id === vehicle.id
          );

          if (!loyalty) {
            return <Text style={s.loyaltyInfo}>Sadakat bilgisi bulunamadı.</Text>;
          }

          return (
            <View style={s.loyaltyBox}>
              <Text style={s.loyaltyTitle}>SADAKAT PROGRAMI</Text>
              <Text style={s.loyaltyCount}>
                {loyalty.completed_load_count} / 20 tamamlanmış yük
              </Text>
              <View style={s.loyaltyTrack}>
                <View
                  style={[
                    s.loyaltyProgress,
                    { width: `${loyalty.progress_count * 5}%` },
                  ]}
                />
              </View>
              {loyalty.is_eligible ? (
                <Text style={s.loyaltySuccess}>
                  Tebrikler, sadakat programına hak kazandınız. Bu sayede sabit hatlarda kontenjan boşluğuna göre isteğiniz doğrultusunda teklif alacaksınız.
                </Text>
              ) : (
                <Text style={s.loyaltyInfo}>
                  Hak kazanmak için {20 - loyalty.completed_load_count} tamamlanmış yük kaldı.
                </Text>
              )}
            </View>
          );
        })()}

        <Pressable
          style={s.vehicleOption}
          onPress={() => startEditVehicle(vehicle)}
        >
          <Text style={s.vehicleSelectedText}>ARACI DÜZENLE</Text>
        </Pressable>
        <Pressable
          style={s.vehicleOption}
          disabled={vehicleSaving}
          onPress={() => confirmDeactivateVehicle(vehicle)}
        >
          <Text style={s.vehicleSelectedText}>ARACI PASİFLEŞTİR</Text>
        </Pressable>
      </View>
    ))
  )}
</View>

<View style={s.offerCard}>
  <Text style={s.sectionTitle}>SÜRÜCÜ DAVET ET</Text>

  <TextInput
    value={driverName}
    onChangeText={setDriverName}
    placeholder="Sürücünün adı ve soyadı"
    style={s.reasonInput}
    placeholderTextColor="#8994A3"
  />

  <Text style={s.sectionTitle}>SÜRÜCÜYE ATANACAK ARAÇ</Text>
  {companyVehicles.length === 0 ? (
    <Text style={s.emptyText}>Aktif araç bulunamadı.</Text>
  ) : (
    companyVehicles.map(vehicle => (
      <Pressable
        key={vehicle.id}
        style={[
          s.vehicleOption,
          selectedVehicleId === vehicle.id && s.vehicleOptionSelected,
        ]}
        onPress={() => setSelectedVehicleId(vehicle.id)}
      >
        <Text style={s.vehicleOptionText}>
          {vehicle.plate_number} · {vehicle.brand || ''} {vehicle.model || ''}
        </Text>
        <Text style={s.vehicleOptionSub}>
          {vehicle.capacity_tons ?? '-'} ton
          {vehicle.trailer_plate ? ` · Dorse: ${vehicle.trailer_plate}` : ''}
        </Text>
        {selectedVehicleId === vehicle.id && (
          <Text style={s.vehicleSelectedText}>SEÇİLDİ</Text>
        )}
      </Pressable>
    ))
  )}

  <TextInput
    value={driverEmail}
    onChangeText={setDriverEmail}
    placeholder="Sürücünün e-posta adresi"
    keyboardType="email-address"
    autoCapitalize="none"
    style={s.reasonInput}
    placeholderTextColor="#8994A3"
  />

  <TextInput
    value={driverPhone}
    onChangeText={setDriverPhone}
    placeholder="Telefon (isteğe bağlı)"
    keyboardType="phone-pad"
    style={s.reasonInput}
    placeholderTextColor="#8994A3"
  />

  <Pressable
    style={s.acceptButton}
    disabled={driverInviteLoading}
    onPress={() => void createDriverInvite()}
  >
    {driverInviteLoading ? (
      <ActivityIndicator color="#FFFFFF" />
    ) : (
      <Text style={s.buttonText}>SÜRÜCÜ DAVETİ OLUŞTUR</Text>
    )}
  </Pressable>

  {!!driverInviteToken && (
    <View style={s.emptyCard}>
      <Text style={s.emptyTitle}>SÜRÜCÜ DAVET KODU</Text>
      <Text selectable style={s.detail}>{driverInviteToken}</Text>
      <Text style={s.infoText}>
        Bu kodu sürücüye güvenli şekilde iletin. 7 gün geçerlidir.
      </Text>
    </View>
  )}
</View>

        <View style={s.offerCard}>
          <View style={s.sectionHeader}>
            <Text style={s.sectionTitle}>SÜRÜCÜLERİM</Text>
            <Pressable onPress={() => void loadCompanyDrivers()}>
              <Text style={s.refreshText}>Yenile</Text>
            </Pressable>
          </View>

          {driversLoading ? (
            <ActivityIndicator size="small" color="#D9A441" />
          ) : companyDrivers.length === 0 ? (
            <Text style={s.emptyText}>
              Henüz firmanıza kayıtlı sürücü bulunmuyor.
            </Text>
          ) : (
            companyDrivers.map(driver => (
              <View key={driver.profile_id} style={s.driverCard}>
                <Text style={s.vehicleOptionText}>
                  {driver.full_name || 'İsimsiz sürücü'}
                </Text>
                {!!driver.phone && (
                  <Text style={s.detail}>Telefon: {driver.phone}</Text>
                )}
                <Text style={s.detail}>
                  Araç: {driver.plate_number || 'Henüz atanmadı'}
                </Text>
                <Text style={s.driverStatus}>
                  {driver.active
                    ? driver.is_available
                      ? 'AKTİF · MÜSAİT'
                      : 'AKTİF · MÜSAİT DEĞİL'
                    : 'PASİF'}
                </Text>

                {driver.active && (
                  <View style={{ marginTop: 12 }}>
                    <Text style={s.detail}>SÜRÜCÜYE ARAÇ ATA</Text>

                    {companyVehicles.length === 0 ? (
                      <Text style={s.emptyText}>
                        Atanabilecek aktif araç bulunmuyor.
                      </Text>
                    ) : (
                      companyVehicles.map(vehicle => (
                        <Pressable
                          key={vehicle.id}
                          style={[
                            s.vehicleOption,
                            driver.vehicle_id === vehicle.id && s.vehicleOptionSelected,
                          ]}
                          disabled={assigningDriverId !== null}
                          onPress={() =>
                            void assignVehicleToDriver(driver, vehicle.id)
                          }
                        >
                          <Text style={s.vehicleOptionText}>
                            {vehicle.plate_number}
                            {driver.vehicle_id === vehicle.id ? ' · ATANMIŞ' : ''}
                          </Text>
                          <Text style={s.vehicleOptionSub}>
                            {[vehicle.brand, vehicle.model, vehicle.capacity_tons ? `${vehicle.capacity_tons} ton` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </Pressable>
                      ))
                    )}

                    {driver.vehicle_id && (
                      <Pressable
                        style={s.vehicleOption}
                        disabled={assigningDriverId !== null}
                        onPress={() =>
                          void assignVehicleToDriver(driver, null)
                        }
                      >
                        <Text style={s.vehicleOptionText}>
                          ARAÇ ATAMASINI KALDIR
                        </Text>
                      </Pressable>
                    )}

                    {assigningDriverId === driver.profile_id && (
                      <ActivityIndicator color="#D9A441" />
                    )}
                  </View>
                )}
              </View>
            ))
          )}
        </View>
        {!!error && <Text style={s.error}>{error}</Text>}
        {!!notice && <Text style={s.notice}>{notice}</Text>}

        <View style={s.loadTabs}>
          <Pressable
            style={[s.loadTab, loadTab === 'active' && s.loadTabActive]}
            onPress={() => setLoadTab('active')}
          >
            <Text style={[s.loadTabText, loadTab === 'active' && s.loadTabTextActive]}>
              Aktif Yükler ({pendingOffers.length + acceptedOffers.length})
            </Text>
          </Pressable>
          <Pressable
            style={[s.loadTab, loadTab === 'history' && s.loadTabActive]}
            onPress={() => setLoadTab('history')}
          >
            <Text style={[s.loadTabText, loadTab === 'history' && s.loadTabTextActive]}>
              Teslim Edilenler ({completedLoads.length})
            </Text>
          </Pressable>
        </View>

        {loadTab === 'active' ? (
          <>
        <View style={s.sectionHeader}>
          <Text style={s.sectionTitle}>YENİ YÜK TEKLİFLERİ</Text>
          <Pressable onPress={() => void loadOffers()}>
            <Text style={s.refreshText}>Yenile</Text>
          </Pressable>
        </View>

        {loading && offers.length === 0 ? (
          <ActivityIndicator size="large" color="#D9A441" />
        ) : pendingOffers.length === 0 ? (
          <View style={s.emptyCard}>
            <Text style={s.emptyTitle}>Bekleyen teklif yok</Text>
            <Text style={s.emptyText}>
              Firmanıza yeni bir yük teklifi gönderildiğinde burada görünecek.
            </Text>
          </View>
        ) : (
          pendingOffers.map(offer => (
            <View key={offer.load_id} style={[s.offerCard, highlightedLoadId === offer.load_id && s.highlightedOfferCard]}>
              <View style={s.offerTop}>
                <Text style={s.loadNumber}>{offer.load_number}</Text>
                <Text style={s.pendingBadge}>YANIT BEKLİYOR</Text>
              </View>

              <Text style={s.price}>
                {Number(offer.agreed_price).toLocaleString('tr-TR')} {offer.currency}
              </Text>
              <Text style={s.priceLabel}>Teklif edilen navlun</Text>

              <View style={s.line} />

              <Text style={s.detailLabel}>ALIŞ ŞEHRİ</Text>
              <Text style={s.detail}>{offer.pickup_address}</Text>

              <Text style={s.detailLabel}>TESLİMAT ŞEHRİ</Text>
              <Text style={s.detail}>{offer.delivery_address}</Text>

              {!!offer.customs_location && (
                <>
                  <Text style={s.detailLabel}>GÜMRÜK</Text>
                  <Text style={s.detail}>{offer.customs_location}</Text>
                </>
              )}

              {!!offer.cargo_type && (
                <Text style={s.detail}>
                  Yük türü: {offer.cargo_type}
                </Text>
              )}

              {!!offer.cargo_description && (
                <Text style={s.detail}>
                  Açıklama: {offer.cargo_description}
                </Text>
              )}

              {offer.tonnage !== null && (
                <Text style={s.detail}>
                  Tonaj: {offer.tonnage} ton
                </Text>
              )}

              {!!offer.pickup_at && (
                <Text style={s.detail}>
                  Yükleme tarihi: {new Date(offer.pickup_at).toLocaleString('tr-TR')}
                </Text>
              )}

              {!!offer.delivery_at && <Text style={s.detail}>Teslimat tarihi: {new Date(offer.delivery_at).toLocaleString("tr-TR")}</Text>}
              {!!offer.response_deadline && (
                <Text style={s.deadline}>
                  Son cevap: {new Date(offer.response_deadline).toLocaleString('tr-TR')}
                </Text>
              )}

              <View style={s.buttonRow}>
                <Pressable
                  disabled={!!submittingId}
                  style={[s.acceptButton, !!submittingId && s.disabled]}
                  onPress={() => confirmAccept(offer)}
                >
                  {submittingId === offer.load_id ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={s.buttonText}>KABUL ET</Text>
                  )}
                </Pressable>

                <Pressable
                  disabled={!!submittingId}
                  style={[s.rejectButton, !!submittingId && s.disabled]}
                  onPress={() => {
                    setRejectingOffer(offer);
                    setRejectionReason('');
                  }}
                >
                  <Text style={s.rejectButtonText}>REDDET</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}

        <Text style={s.sectionTitle}>KABUL EDİLEN YÜKLER</Text>

        {acceptedOffers.length === 0 ? (
          <View style={s.emptyCard}>
            <Text style={s.emptyText}>
              Henüz kabul edilmiş yük bulunmuyor.
            </Text>
          </View>
        ) : (
          acceptedOffers.map(offer => {
            const availableDrivers = companyDrivers.filter(
              driver => driver.active && driver.is_available
            );
            return (
              <View key={offer.load_id} style={[s.acceptedCard, highlightedLoadId === offer.load_id && s.highlightedOfferCard]}>
                <View style={s.offerTop}>
                  <Text style={s.loadNumber}>{offer.load_number}</Text>
                  <Text style={s.acceptedBadge}>KABUL EDİLDİ</Text>
                </View>
                <Text style={s.price}>
                  {Number(offer.agreed_price).toLocaleString('tr-TR')} {offer.currency}
                </Text>
                <Text style={s.detail}>
                  {offer.pickup_address} → {offer.delivery_address}
                </Text>

                {!!offer.pickup_customs_location && (
                  <Text style={s.infoText}>Alış gümrüğü: {offer.pickup_customs_location}</Text>
                )}
                {!!(offer.delivery_customs_location || offer.customs_location) && (
                  <Text style={s.infoText}>Teslimat gümrüğü: {offer.delivery_customs_location || offer.customs_location}</Text>
                )}

                <Text style={[s.detailLabel, { marginTop: 14 }]}>SÜRÜCÜ SEÇ</Text>
                {availableDrivers.length === 0 ? (
                  <Text style={s.infoText}>Müsait ve aktif sürücü bulunmuyor.</Text>
                ) : availableDrivers.map(driver => (
                  <Pressable
                    key={driver.profile_id}
                    onPress={() => setSelectedLoadDrivers(prev => ({ ...prev, [offer.load_id]: driver.profile_id }))}
                    style={{
                      padding: 11,
                      marginTop: 6,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: selectedLoadDrivers[offer.load_id] === driver.profile_id ? '#D9A441' : '#394150',
                      backgroundColor: selectedLoadDrivers[offer.load_id] === driver.profile_id ? '#332B1D' : '#202833',
                    }}
                  >
                    <Text style={s.detail}>
                      {selectedLoadDrivers[offer.load_id] === driver.profile_id ? '✓ ' : ''}
                      {driver.full_name || 'İsimsiz sürücü'}
                      {driver.phone ? ` · ${driver.phone}` : ''}
                    </Text>
                  </Pressable>
                ))}

                <Text style={[s.detailLabel, { marginTop: 14 }]}>ARAÇ SEÇ</Text>
                {companyVehicles.length === 0 ? (
                  <Text style={s.infoText}>Aktif araç bulunmuyor.</Text>
                ) : companyVehicles.map(vehicle => (
                  <Pressable
                    key={vehicle.id}
                    onPress={() => setSelectedLoadVehicles(prev => ({ ...prev, [offer.load_id]: vehicle.id }))}
                    style={{
                      padding: 11,
                      marginTop: 6,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: selectedLoadVehicles[offer.load_id] === vehicle.id ? '#D9A441' : '#394150',
                      backgroundColor: selectedLoadVehicles[offer.load_id] === vehicle.id ? '#332B1D' : '#202833',
                    }}
                  >
                    <Text style={s.detail}>
                      {selectedLoadVehicles[offer.load_id] === vehicle.id ? '✓ ' : ''}
                      {vehicle.plate_number}
                      {vehicle.brand || vehicle.model ? ` · ${[vehicle.brand, vehicle.model].filter(Boolean).join(' ')}` : ''}
                    </Text>
                  </Pressable>
                ))}

                <Pressable
                  disabled={
                    assigningDriverId === offer.load_id ||
                    !selectedLoadDrivers[offer.load_id] ||
                    !selectedLoadVehicles[offer.load_id] ||
                    availableDrivers.length === 0 ||
                    companyVehicles.length === 0
                  }
                  onPress={() => void assignDriverAndVehicle(offer.load_id, offer.load_number)}
                  style={{
                    marginTop: 16,
                    padding: 14,
                    borderRadius: 9,
                    alignItems: 'center',
                    backgroundColor:
                      assigningDriverId === offer.load_id ||
                      !selectedLoadDrivers[offer.load_id] ||
                      !selectedLoadVehicles[offer.load_id] ||
                      availableDrivers.length === 0 ||
                      companyVehicles.length === 0
                        ? '#555B63'
                        : '#D9A441',
                  }}
                >
                  {assigningDriverId === offer.load_id ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={{ color: '#111827', fontWeight: '800' }}>
                      SÜRÜCÜ VE ARACI BU YÜKE ATA
                    </Text>
                  )}
                </Pressable>
              </View>
            );
          })
        )}
          </>
        ) : (
          <View>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>TAMAMLANAN YÜK GEÇMİŞİ</Text>
              <Pressable onPress={() => void loadOffers()}>
                <Text style={s.refreshText}>Yenile</Text>
              </Pressable>
            </View>
            {loading && completedLoads.length === 0 ? (
              <ActivityIndicator size="large" color="#D9A441" />
            ) : completedLoads.length === 0 ? (
              <View style={s.emptyCard}>
                <Text style={s.emptyTitle}>Henüz teslim edilmiş yük yok</Text>
                <Text style={s.emptyText}>
                  Teslim edilen ve tamamlanan yükler burada listelenecek.
                </Text>
              </View>
            ) : (
              completedLoads.map(load => (
                <Pressable
                  key={load.load_id}
                  style={s.historyRow}
                  onPress={() => setSelectedHistoryLoad(load)}
                >
                  <View style={s.historyRowTop}>
                    <Text style={s.historyNumber}>{load.load_number}</Text>
                    <Text style={s.historyStatus}>
                      {load.status === 'completed' ? 'TAMAMLANDI' : 'TESLİM EDİLDİ'}
                    </Text>
                  </View>
                  <Text style={s.historyRoute} numberOfLines={1}>
                    {load.pickup_address || 'Alış adresi yok'} → {load.delivery_address || 'Teslimat adresi yok'}
                  </Text>
                  <Text style={s.historyMeta}>
                    {load.delivery_at
                      ? new Date(load.delivery_at).toLocaleDateString('tr-TR')
                      : 'Teslimat tarihi belirtilmemiş'}
                    {' · '}
                    {Number(load.agreed_price).toLocaleString('tr-TR')} {load.currency}
                  </Text>
                </Pressable>
              ))
            )}
          </View>
        )}
      </ScrollView>

      <Modal
        visible={selectedHistoryLoad !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedHistoryLoad(null)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.historyModalCard}>
            <ScrollView>
              <Text style={s.modalTitle}>Yük Detayları</Text>
              {!!selectedHistoryLoad && (
                <>
                  <Text style={s.historyNumber}>{selectedHistoryLoad.load_number}</Text>
                  <Text style={s.historyStatus}>
                    {selectedHistoryLoad.status === 'completed' ? 'TAMAMLANDI' : 'TESLİM EDİLDİ'}
                  </Text>

                  <Text style={s.detailLabel}>ALIŞ ADRESİ</Text>
                  <Text style={s.detail}>{selectedHistoryLoad.pickup_address || 'Belirtilmemiş'}</Text>

                  <Text style={s.detailLabel}>TESLİMAT ADRESİ</Text>
                  <Text style={s.detail}>{selectedHistoryLoad.delivery_address || 'Belirtilmemiş'}</Text>

                  {!!selectedHistoryLoad.customs_location && <>
                    <Text style={s.detailLabel}>GÜMRÜK</Text>
                    <Text style={s.detail}>{selectedHistoryLoad.customs_location}</Text>
                  </>}

                  {!!selectedHistoryLoad.cargo_type && <>
                    <Text style={s.detailLabel}>YÜK TÜRÜ</Text>
                    <Text style={s.detail}>{selectedHistoryLoad.cargo_type}</Text>
                  </>}

                  {!!selectedHistoryLoad.cargo_description && <>
                    <Text style={s.detailLabel}>YÜK AÇIKLAMASI</Text>
                    <Text style={s.detail}>{selectedHistoryLoad.cargo_description}</Text>
                  </>}

                  {selectedHistoryLoad.tonnage !== null && <>
                    <Text style={s.detailLabel}>TONAJ</Text>
                    <Text style={s.detail}>{selectedHistoryLoad.tonnage} ton</Text>
                  </>}

                  <Text style={s.detailLabel}>YÜKLEME TARİHİ</Text>
                  <Text style={s.detail}>
                    {selectedHistoryLoad.pickup_at
                      ? new Date(selectedHistoryLoad.pickup_at).toLocaleString('tr-TR')
                      : 'Belirtilmemiş'}
                  </Text>

                  <Text style={s.detailLabel}>TESLİMAT TARİHİ</Text>
                  <Text style={s.detail}>
                    {selectedHistoryLoad.delivery_at
                      ? new Date(selectedHistoryLoad.delivery_at).toLocaleString('tr-TR')
                      : 'Belirtilmemiş'}
                  </Text>

                  <Text style={s.detailLabel}>ANLAŞILAN NAVLUN</Text>
                  <Text style={s.historyPrice}>
                    {Number(selectedHistoryLoad.agreed_price).toLocaleString('tr-TR')} {selectedHistoryLoad.currency}
                  </Text>
                </>
              )}
            </ScrollView>
            <Pressable
              style={s.historyCloseButton}
              onPress={() => setSelectedHistoryLoad(null)}
            >
              <Text style={s.buttonText}>KAPAT</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={rejectingOffer !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectingOffer(null)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Teklifi reddet</Text>
            <Text style={s.modalDescription}>
              {rejectingOffer?.load_number} numaralı yük için ret nedenini yazın.
            </Text>

            <TextInput
              value={rejectionReason}
              onChangeText={setRejectionReason}
              placeholder="Ret nedeniniz..."
              placeholderTextColor="#8994A3"
              multiline
              style={s.reasonInput}
              editable={!submittingId}
            />

            <View style={s.buttonRow}>
              <Pressable
                style={s.cancelButton}
                onPress={() => setRejectingOffer(null)}
              >
                <Text style={s.cancelText}>VAZGEÇ</Text>
              </Pressable>

              <Pressable
                style={s.rejectButton}
                disabled={!!submittingId}
                onPress={submitRejection}
              >
                <Text style={s.buttonText}>GÖNDER</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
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
  loadTabActive: {
    backgroundColor: '#10243E',
  },
  loadTabText: {
    color: '#526176',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  loadTabTextActive: {
    color: '#FFFFFF',
  },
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
  historyModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 20,
    width: '100%',
    maxHeight: '85%',
  },
  historyPrice: {
    color: '#10243E',
    fontSize: 22,
    fontWeight: '900',
    marginTop: 5,
    marginBottom: 15,
  },
  historyCloseButton: {
    backgroundColor: '#10243E',
    padding: 14,
    borderRadius: 9,
    alignItems: 'center',
    marginTop: 14,
  },

  container: { flex: 1, backgroundColor: '#F3F6FA' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    backgroundColor: '#FFFFFF',
    paddingTop: 48,
    paddingBottom: 22,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E9F0',
  },
  brand: { fontSize: 23, fontWeight: '900', color: '#10243E' },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#D9A441',
    marginTop: 9,
  },
  headerSub: { fontSize: 11, color: '#68768A', marginTop: 5 },
  content: { flex: 1 },
  contentInner: { padding: 16, paddingBottom: 40 },
  summaryRow: { flexDirection: 'row', gap: 12, marginBottom: 22 },
  summaryCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E4E9F0',
  },
  summaryNumber: { fontSize: 27, fontWeight: '900', color: '#10243E' },
  summaryLabel: { fontSize: 12, color: '#68768A', marginTop: 5 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: '#10243E',
    marginBottom: 12,
    marginTop: 8,
  },
  refreshText: { color: '#B88627', fontWeight: '800' },
  vehicleOption: {
    borderWidth: 1,
    borderColor: '#E4E9F0',
    borderRadius: 10,
    padding: 12,
    marginBottom: 9,
    backgroundColor: '#F8FAFC',
  },
  vehicleOptionSelected: {
    borderColor: '#D9A441',
    borderWidth: 2,
    backgroundColor: '#FFF9EC',
  },
  vehicleOptionText: {
    color: '#10243E',
    fontSize: 14,
    fontWeight: '800',
  },
  vehicleOptionSub: {
    color: '#68768A',
    fontSize: 12,
    marginTop: 5,
  },
  vehicleSelectedText: {
    color: '#B88627',
    fontSize: 10,
    fontWeight: '900',
    marginTop: 6,
  },
  emptyText: {
    color: '#68768A',
    fontSize: 12,
    marginBottom: 12,
  },
  loyaltyBox: {
    marginTop: 12,
    marginBottom: 10,
    padding: 12,
    backgroundColor: '#FFF9EC',
    borderRadius: 10,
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
    marginTop: 7,
    marginBottom: 8,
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
  driverCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E4E9F0',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  driverStatus: {
    color: '#267044',
    fontSize: 11,
    fontWeight: '900',
    marginTop: 8,
  },
  offerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E4E9F0',
  },
  highlightedOfferCard: { borderColor: '#D9A441', borderWidth: 3, backgroundColor: '#FFF9EA' },
  acceptedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#D8E8DD',
  },
  offerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  loadNumber: { fontSize: 16, fontWeight: '900', color: '#10243E' },
  pendingBadge: {
    color: '#9A6A13',
    backgroundColor: '#FFF3D8',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    fontSize: 10,
    fontWeight: '900',
  },
  acceptedBadge: {
    color: '#267044',
    backgroundColor: '#E5F4EA',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    fontSize: 10,
    fontWeight: '900',
  },
  price: {
    fontSize: 27,
    fontWeight: '900',
    color: '#10243E',
    marginTop: 16,
  },
  priceLabel: { color: '#68768A', fontSize: 12, marginTop: 2 },
  line: { height: 1, backgroundColor: '#E8ECF2', marginVertical: 15 },
  detailLabel: {
    fontSize: 10,
    fontWeight: '900',
    color: '#B88627',
    marginTop: 10,
    marginBottom: 4,
  },
  detail: { color: '#34445A', fontSize: 13, lineHeight: 20, marginTop: 5 },
  deadline: { color: '#A36D16', fontSize: 12, fontWeight: '700', marginTop: 12 },
  buttonRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  acceptButton: {
    flex: 1,
    backgroundColor: '#10243E',
    padding: 14,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectButton: {
    flex: 1,
    backgroundColor: '#B84040',
    padding: 14,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12 },
  rejectButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12 },
  disabled: { opacity: 0.5 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderRadius: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E4E9F0',
  },
  emptyTitle: { fontWeight: '800', color: '#10243E', fontSize: 15 },
  infoText: { color: '#68768A', fontSize: 12, marginTop: 10 },
  error: {
    color: '#B42318',
    backgroundColor: '#FEECEB',
    padding: 12,
    borderRadius: 8,
    marginBottom: 14,
  },
  notice: {
    color: '#267044',
    backgroundColor: '#E5F4EA',
    padding: 12,
    borderRadius: 8,
    marginBottom: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 22,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 20,
  },
  modalTitle: { fontSize: 18, fontWeight: '900', color: '#10243E' },
  modalDescription: { fontSize: 13, color: '#68768A', marginTop: 8 },
  reasonInput: {
    minHeight: 100,
    borderWidth: 1,
    borderColor: '#D8DEE8',
    borderRadius: 9,
    padding: 12,
    marginTop: 16,
    color: '#10243E',
    textAlignVertical: 'top',
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#E9EDF3',
    padding: 14,
    borderRadius: 9,
    alignItems: 'center',
  },
  cancelText: { color: '#34445A', fontWeight: '900', fontSize: 12 },
});
