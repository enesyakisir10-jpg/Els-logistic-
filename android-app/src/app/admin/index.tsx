import { useEffect, useState } from 'react';
import {View, Text, StyleSheet, ActivityIndicator, ScrollView,
  Pressable, Alert, RefreshControl, TextInput, Linking, Share} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';
import { WebView } from 'react-native-webview';
import TutorialGuide from '../../components/TutorialGuide';

function parseAdminDateInput(value: string, withTime: boolean): Date | null {
  const pattern = withTime
    ? /^(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})$/
    : /^(\d{2})\.(\d{2})\.(\d{4})$/;
  const match = value.trim().match(pattern);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const hour = withTime ? Number(match[4]) : 12;
  const minute = withTime ? Number(match[5]) : 0;

  const date = new Date(year, month - 1, day, hour, minute);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) return null;

  return date;
}

function formatAdminDate(value: string | null, includeTime = false): string {
  if (!value) return 'Belirtilmedi';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Belirtilmedi';

  const formatted = date.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  return includeTime
    ? `${formatted} ${date.toLocaleTimeString('tr-TR', {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    : formatted;
}

type LiveVehicleLocation = {
  vehicle_id: string;
  plate_number: string;
  driver_name: string;
  company_name: string;
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  speed_mps: number | null;
  heading_deg: number | null;
  recorded_at: string;
  load_id: string;
};

type AdminVehicle = {
  id: string;
  plate_number: string;
  trailer_plate: string | null;
  brand: string | null;
  model: string | null;
  manufacture_year: number | null;
  capacity_tons: number | null;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  pallet_capacity: number | null;
  active: boolean;
  company_id: string | null;
  assigned_driver_id: string | null;
  company_name: string;
  assigned_driver: string;
  active_load_count: number;
  completed_load_count: number;
};

type AdminCompany = {
  id: string;
  owner_profile_id: string;
  company_name: string;
  company_email: string | null;
  company_phone: string | null;
  approval_status: string;
  carrier_level: number;
  owner_name: string;
  vehicle_count: number;
  driver_count: number;
};

type AdminDriver = {
  id: string;
  profile_id: string;
  full_name: string;
  phone: string | null;
  company_id: string | null;
  company_name: string;
  vehicle_id: string | null;
  plate_number: string;
  active: boolean;
  is_available: boolean;
  gps_sharing_enabled: boolean;
};

type AdminLoad = {
  id: string;
  load_number: string;
  pickup_address: string;
  delivery_address: string;
  pickup_city: string;
  delivery_city: string;
  pickup_at: string | null;
  delivery_at: string | null;
  customs_location: string | null;
  pickup_customs_location: string | null;
  delivery_customs_location: string | null;
  driver_addresses_released: boolean;
  driver_id: string | null;
  vehicle_id: string | null;
  cargo_type: string | null;
  cargo_description: string | null;
  tonnage: number | null;
  agreed_price: number;
  currency: string;
  status: string;
  carrier_offer_status: string;
  carrier_company_id: string | null;
  carrier_company_name?: string;
  quickpay_enabled: boolean;
  quickpay_price: number | null;
  selected_payment_type: string;
  standard_maturity_days: number | null;
  created_at: string;
};

type AdminPayment = {
  id: string;
  load_id: string;
  amount: number;
  currency: string;
  paid: boolean;
  paid_at: string | null;
  load_number: string;
  company_name: string;
};

type AdminDocument = {
  id: string;
  load_id: string;
  driver_id: string | null;
  stage: string;
  evidence_type: string;
  file_path: string;
  uploaded_at: string;
  review_status: string;
  rejection_reason: string | null;
  invoice_amount: number | null;
  invoice_currency: string | null;
  invoice_matches_agreed: boolean | null;
  load_number: string;
  driver_name: string;
};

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
  'Canlı GPS Takibi',
  'Belgeler',
  'Ödemeler',
  'Ayarlar',
];

export default function AdminScreen() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [activePage, setActivePage] = useState('Genel Bakış');
  const [applications, setApplications] = useState<Application[]>([]);
  const [vehicles, setVehicles] = useState<AdminVehicle[]>([]);
  const [editingVehicleId, setEditingVehicleId] = useState('');
  const [vehicleLength, setVehicleLength] = useState('');
  const [vehicleWidth, setVehicleWidth] = useState('');
  const [vehicleHeight, setVehicleHeight] = useState('');
  const [vehiclePalletCapacity, setVehiclePalletCapacity] = useState('');
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [drivers, setDrivers] = useState<AdminDriver[]>([]);
  const [companies, setCompanies] = useState<AdminCompany[]>([]);
  const [loads, setLoads] = useState<AdminLoad[]>([]);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [documents, setDocuments] = useState<AdminDocument[]>([]);
  const [liveLocations, setLiveLocations] = useState<LiveVehicleLocation[]>([]);
  const [selectedMapVehicleId, setSelectedMapVehicleId] = useState('');
  const [documentReasons, setDocumentReasons] = useState<Record<string, string>>({});


  const [assigningLoadId, setAssigningLoadId] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [pickupAddressEdits, setPickupAddressEdits] = useState<Record<string, string>>({});
  const [deliveryAddressEdits, setDeliveryAddressEdits] = useState<Record<string, string>>({});
  const [pickupCustomsLocationEdits, setPickupCustomsLocationEdits] = useState<Record<string, string>>({});
  const [deliveryCustomsLocationEdits, setDeliveryCustomsLocationEdits] = useState<Record<string, string>>({});
  const [showLoadForm, setShowLoadForm] = useState(false);
  const [loadPickup, setLoadPickup] = useState('');
  const [loadDelivery, setLoadDelivery] = useState('');
  const [loadPickupAt, setLoadPickupAt] = useState('');
  const [loadDeliveryAt, setLoadDeliveryAt] = useState('');
  const [loadCustoms, setLoadCustoms] = useState('');
  const [loadCargoType, setLoadCargoType] = useState('');
  const [loadCargoDescription, setLoadCargoDescription] = useState('');
  const [loadTonnage, setLoadTonnage] = useState('');
  const [loadPrice, setLoadPrice] = useState('');
  const [standardMaturityDays, setStandardMaturityDays] = useState('');
  const [quickpayEnabled, setQuickpayEnabled] = useState(false);
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const approvedCompanies = companies.filter(company => company.approval_status === 'approved');


  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedOverviewSection, setSelectedOverviewSection] = useState('');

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

  async function loadLiveLocations() {
    setLoading(true);
    setError('');
    const { data, error: fetchError } = await supabase.rpc('get_live_vehicle_locations');
    if (fetchError) {
      setError('GPS konumları yüklenemedi: ' + fetchError.message);
    } else {
      setLiveLocations((data || []) as LiveVehicleLocation[]);
    }
    setLoading(false);
  }

  async function loadLoads() {
    setLoading(true);
    setError('');

    const { data, error: fetchError } = await supabase
      .from('loads')
      .select('id, load_number, pickup_address, delivery_address, pickup_city, delivery_city, pickup_at, delivery_at, customs_location, pickup_customs_location, delivery_customs_location, driver_addresses_released, driver_id, vehicle_id, cargo_type, cargo_description, tonnage, agreed_price, currency, status, carrier_offer_status, carrier_company_id, quickpay_enabled, quickpay_price, selected_payment_type, standard_maturity_days, created_at')
      .order('created_at', { ascending: false });

    if (fetchError) {
      setError('Taşımalar yüklenemedi: ' + fetchError.message);
    } else {
      const { data: companyData, error: companyError } = await supabase
        .from('carrier_companies')
        .select('id, company_name');

      if (companyError) {
        setError('Firma bilgileri yüklenemedi: ' + companyError.message);
      } else {
        const companyNames = new Map(
          (companyData || []).map(company => [company.id, company.company_name])
        );

        setLoads((data || []).map(load => ({
          ...load,
          carrier_company_name: load.carrier_company_id
            ? companyNames.get(load.carrier_company_id) || 'Firma bulunamadı'
            : 'Henüz firma atanmamış',
        })) as AdminLoad[]);
      }
    }

    setLoading(false);
  }

  async function confirmDelivery(loadId: string) {
    Alert.alert(
      'Teslimatı onayla',
      'Bu taşımanın teslimatını onaylamak istiyor musunuz?',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Onayla',
          onPress: async () => {
            setLoading(true);
            const { error: confirmError } = await supabase.rpc(
              'confirm_load_delivery',
              { p_load_id: loadId }
            );
            setLoading(false);

            if (confirmError) {
              Alert.alert('Onay başarısız', confirmError.message);
              return;
            }

            Alert.alert('Başarılı', 'Teslimat onaylandı. Ödeme kaydı anlaşılan navlun tutarı üzerinden oluşturuldu.');
            await loadLoads();
            await loadPayments();
          },
        },
      ]
    );
  }

  async function loadDocuments() {
    setLoading(true);
    setError('');

    const [documentResult, loadResult, driverResult, profileResult] =
      await Promise.all([
        supabase.from('load_stage_evidence').select(
          'id, load_id, driver_id, stage, evidence_type, file_path, uploaded_at, review_status, rejection_reason, invoice_amount, invoice_currency, invoice_matches_agreed'
        ).eq('review_status', 'pending').order('uploaded_at', { ascending: false }),
        supabase.from('loads').select('id, load_number'),
        supabase.from('drivers').select('id, profile_id'),
        supabase.from('profiles').select('id, full_name'),
      ]);

    const failure =
      documentResult.error || loadResult.error ||
      driverResult.error || profileResult.error;

    if (failure) {
      setError('Belgeler yüklenemedi: ' + failure.message);
      setLoading(false);
      return;
    }

    const loadMap = new Map(
      (loadResult.data || []).map(item => [item.id, item.load_number])
    );
    const profileMap = new Map(
      (profileResult.data || []).map(item => [item.id, item.full_name])
    );
    const driverMap = new Map(
      (driverResult.data || []).map(item => [
        item.id,
        profileMap.get(item.profile_id) || 'İsimsiz sürücü',
      ])
    );

    setDocuments((documentResult.data || []).map(item => ({
      ...item,
      load_number: loadMap.get(item.load_id) || 'Taşıma bulunamadı',
      driver_name: item.driver_id
        ? driverMap.get(item.driver_id) || 'Sürücü bulunamadı'
        : 'Sürücü belirtilmemiş',
    })) as AdminDocument[]);

    setLoading(false);
  }

  async function reviewDocument(documentId: string, decision: 'approved' | 'rejected') {
    const reason = (documentReasons[documentId] || '').trim();

    if (decision === 'rejected' && !reason) {
      Alert.alert('Eksik gerekçe', 'Belgeyi reddetmek için açıklama yazmalısınız.');
      return;
    }

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      Alert.alert('Oturum hatası', 'Yönetici oturumu doğrulanamadı.');
      return;
    }

    setLoading(true);
    const { data, error: updateError } = await supabase
      .from('load_stage_evidence')
      .update({
        review_status: decision,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        rejection_reason: decision === 'rejected' ? reason : null,
      })
      .eq('id', documentId)
      .eq('review_status', 'pending')
      .select('id')
      .maybeSingle();

    setLoading(false);

    if (updateError || !data) {
      Alert.alert('İşlem başarısız', updateError?.message || 'Belge artık beklemede değil veya işlem yetkiniz bulunmuyor.');
      return;
    }

    setDocumentReasons(previous => {
      const next = { ...previous };
      delete next[documentId];
      return next;
    });

    Alert.alert('Başarılı', decision === 'approved' ? 'Belge onaylandı.' : 'Belge reddedildi.');
    await loadDocuments();
  }

  async function openDocument(filePath: string) {
    const result = await supabase.storage.from('els-load-evidence').createSignedUrl(filePath, 300);
    if (result.error || result.data == null) {
      Alert.alert('Belge açılamadı', result.error?.message || 'Güvenli bağlantı oluşturulamadı.');
      return;
    }
    try {
      await Linking.openURL(result.data.signedUrl);
    } catch {
      Alert.alert('Belge açılamadı', 'Dosya bu cihazda açılamadı.');
    }
  }

  async function loadPayments() {
    setLoading(true);
    setError('');

    const [paymentResult, loadResult, companyResult] = await Promise.all([
      supabase.from('payments').select(
        'id, load_id, amount, currency, paid, paid_at'
      ).order('paid', { ascending: true }),
      supabase.from('loads').select('id, load_number, carrier_company_id'),
      supabase.from('carrier_companies').select('id, company_name'),
    ]);

    if (paymentResult.error || loadResult.error || companyResult.error) {
      setError(
        'Ödemeler yüklenemedi: ' +
        (paymentResult.error?.message || loadResult.error?.message ||
         companyResult.error?.message)
      );
      setLoading(false);
      return;
    }

    const loadMap = new Map(
      (loadResult.data || []).map(item => [item.id, item])
    );
    const companyMap = new Map(
      (companyResult.data || []).map(item => [item.id, item.company_name])
    );

    setPayments((paymentResult.data || []).map(payment => {
      const load = loadMap.get(payment.load_id);
      return {
        ...payment,
        load_number: load?.load_number || 'Taşıma bulunamadı',
        company_name: load?.carrier_company_id
          ? companyMap.get(load.carrier_company_id) || 'Firma bulunamadı'
          : 'Firma belirtilmemiş',
      };
    }) as AdminPayment[]);

    setLoading(false);
  }

  async function markPaymentPaid(paymentId: string) {
    Alert.alert(
      'Ödemeyi tamamla',
      'Bu ödemenin yapıldığını onaylıyor musunuz?',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Ödemeyi tamamla',
          onPress: async () => {
            setLoading(true);
            const { error: paymentError } = await supabase.rpc(
              'mark_payment_as_paid',
              { p_payment_id: paymentId }
            );
            setLoading(false);

            if (paymentError) {
              Alert.alert('Ödeme tamamlanamadı', paymentError.message);
              return;
            }

            Alert.alert('Başarılı', 'Ödeme tamamlandı.');
            loadPayments();
          },
        },
      ]
    );
  }

  async function assignLoad(loadId: string) {
    if (!selectedDriverId || !selectedVehicleId) {
      Alert.alert('Eksik seçim', 'Bir sürücü ve araç seçmelisiniz.');
      return;
    }

    setLoading(true);
    const { error: assignError } = await supabase.rpc('assign_load_to_driver', {
      p_load_id: loadId,
      p_driver_id: selectedDriverId,
      p_vehicle_id: selectedVehicleId,
    });
    setLoading(false);

    if (assignError) {
      Alert.alert('Atama başarısız', assignError.message);
      return;
    }

    setAssigningLoadId('');
    setSelectedDriverId('');
    setSelectedVehicleId('');
    Alert.alert('Başarılı', 'Sürücü ve araç taşıma işlemine atandı.');
    await loadLoads();
    await loadDrivers();
    await loadVehicles();
  }

  async function saveLoadAddresses(loadId: string) {
    const pickup = pickupAddressEdits[loadId]?.trim() || '';
    const delivery = deliveryAddressEdits[loadId]?.trim() || '';
    const pickupCustoms = pickupCustomsLocationEdits[loadId]?.trim() || null;
    const deliveryCustoms = deliveryCustomsLocationEdits[loadId]?.trim() || null;

    if (!pickup || !delivery) {
      Alert.alert('Eksik adres', 'Alış ve teslimat adreslerinin ikisini de girin.');
      return;
    }

    setLoading(true);
    const { error: addressError } = await supabase.rpc('update_load_addresses', {
      p_load_id: loadId,
      p_pickup_address: pickup,
      p_delivery_address: delivery,
      p_pickup_customs_location: pickupCustoms,
      p_delivery_customs_location: deliveryCustoms,
    });
    setLoading(false);

    if (addressError) {
      Alert.alert('Adresler kaydedilemedi', addressError.message);
      return;
    }

    Alert.alert('Başarılı', 'Alış, teslimat ve iki gümrük adresi kaydedildi.');
    await loadLoads();
  }

  async function releaseDriverAddresses(loadId: string) {
    setLoading(true);
    const { error: releaseError } = await supabase.rpc('release_load_addresses_to_driver', {
      p_load_id: loadId,
    });
    setLoading(false);

    if (releaseError) {
      Alert.alert('Adresler açılamadı', releaseError.message);
      return;
    }

    Alert.alert('Başarılı', 'Tam alış, teslimat ve gümrük adresleri sürücüye açıldı.');
    await loadLoads();
  }

  async function createLoad() {
    if (!selectedCompanyId) {
      Alert.alert('Firma seçilmedi', 'Teklif gönderilecek onaylı firmayı seçin.');
      return;
    }

    if (!loadPickup.trim() || !loadDelivery.trim() || !loadPrice.trim() || !loadPickupAt.trim() || !loadDeliveryAt.trim()) {
      Alert.alert('Eksik bilgi', 'Alış şehri, teslimat şehri, iki tarih ve navlun fiyatı zorunludur.');
      return;
    }

    const pickupDate = parseAdminDateInput(loadPickupAt, true);
    const deliveryDate = parseAdminDateInput(loadDeliveryAt, false);

    if (!pickupDate || !deliveryDate) {
      Alert.alert(
        'Hatalı tarih',
        'Alış tarihini GG.AA.YYYY SS:DD, teslim tarihini GG.AA.YYYY biçiminde girin. Örnek: 22.12.2026 09:30 ve 24.12.2026'
      );
      return;
    }

    const pickupDay = new Date(
      pickupDate.getFullYear(), pickupDate.getMonth(), pickupDate.getDate()
    );
    const deliveryDay = new Date(
      deliveryDate.getFullYear(), deliveryDate.getMonth(), deliveryDate.getDate()
    );

    if (deliveryDay < pickupDay) {
      Alert.alert('Hatalı tarih', 'Teslimat tarihi alış tarihinden önce olamaz.');
      return;
    }

    const price = Number(loadPrice.replace(',', '.'));
    const tonnage = loadTonnage.trim()
      ? Number(loadTonnage.replace(',', '.'))
      : null;

    if (!Number.isFinite(price) || price <= 0) {
      Alert.alert('Hatalı fiyat', 'Navlun fiyatı sıfırdan büyük olmalıdır.');
      return;
    }

    if (tonnage !== null && (!Number.isFinite(tonnage) || tonnage <= 0)) {
      Alert.alert('Hatalı tonaj', 'Tonaj pozitif bir sayı olmalıdır.');
      return;
    }

    setLoading(true);

    const { error: offerError } = await supabase.rpc('create_carrier_load_offer', {
      p_load_number: `LUN-${Date.now()}`,
      p_carrier_company_id: selectedCompanyId,
      p_pickup_address: loadPickup.trim(),
      p_delivery_address: loadDelivery.trim(),
      p_agreed_price: price,
      p_carrier_offer_deadline: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      p_cargo_type: loadCargoType.trim() || null,
      p_cargo_description: loadCargoDescription.trim() || null,
      p_tonnage: tonnage,
      p_pickup_at: pickupDate.toISOString(),
      p_delivery_at: deliveryDate.toISOString(),
      p_customs_location: loadCustoms.trim() || null,
      p_currency: 'EUR',
      p_quickpay_enabled: quickpayEnabled,
      p_standard_maturity_days: standardMaturityDays.trim() ? Number(standardMaturityDays) : null,
    });

    setLoading(false);

    if (offerError) {
      Alert.alert('Teklif gönderilemedi', offerError.message);
      return;
    }

    setShowLoadForm(false);
    setSelectedCompanyId('');
    setLoadPickup('');
    setLoadDelivery('');
    setLoadPickupAt('');
    setLoadDeliveryAt('');
    setLoadCustoms('');
    setLoadCargoType('');
    setLoadCargoDescription('');
    setLoadTonnage('');
    setLoadPrice('');
    setQuickpayEnabled(false);

    Alert.alert('Başarılı', 'Taşıma teklifi seçilen firmaya gönderildi.');
    await loadLoads();
  }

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

  function startEditVehicle(vehicle: AdminVehicle) {
    setEditingVehicleId(vehicle.id);
    setVehicleLength(vehicle.length_mm != null ? String(vehicle.length_mm / 1000) : '');
    setVehicleWidth(vehicle.width_mm != null ? String(vehicle.width_mm / 1000) : '');
    setVehicleHeight(vehicle.height_mm != null ? String(vehicle.height_mm / 1000) : '');
    setVehiclePalletCapacity(vehicle.pallet_capacity != null ? String(vehicle.pallet_capacity) : '');
  }

  async function saveVehicleDimensions(vehicle: AdminVehicle) {
    const values = [vehicleLength, vehicleWidth, vehicleHeight, vehiclePalletCapacity];
    const hasAny = values.some(value => value.trim() !== '');

    if (hasAny) {
      const dimensions = values.slice(0, 3).map(value => Number(value.trim().replace(',', '.')));
      const pallets = Number(vehiclePalletCapacity.trim());

      if (
        dimensions.some(value => !Number.isFinite(value) || value <= 0) ||
        !Number.isInteger(pallets) || pallets <= 0
      ) {
        Alert.alert('Eksik veya hatalı ölçü', 'Uzunluk, genişlik, yükseklik ve Euro palet kapasitesinin tamamını pozitif değerlerle girin.');
        return;
      }
    }

    setSavingVehicle(true);
    const { error: updateError } = await supabase
      .from('vehicles')
      .update({
        length_mm: hasAny ? Math.round(Number(vehicleLength.trim().replace(',', '.')) * 1000) : null,
        width_mm: hasAny ? Math.round(Number(vehicleWidth.trim().replace(',', '.')) * 1000) : null,
        height_mm: hasAny ? Math.round(Number(vehicleHeight.trim().replace(',', '.')) * 1000) : null,
        pallet_capacity: hasAny ? Number(vehiclePalletCapacity.trim()) : null,
      })
      .eq('id', vehicle.id);

    setSavingVehicle(false);

    if (updateError) {
      Alert.alert('Kaydedilemedi', updateError.message);
      return;
    }

    setEditingVehicleId('');
    setVehicleLength('');
    setVehicleWidth('');
    setVehicleHeight('');
    setVehiclePalletCapacity('');
    await loadVehicles();
    Alert.alert('Başarılı', 'Araç ölçüleri güncellendi.');
  }

  async function loadVehicles() {
    setLoading(true);
    setError('');

    const [vehicleResult, companyResult, profileResult, loadResult] = await Promise.all([
      supabase.from('vehicles').select(
        'id, plate_number, trailer_plate, brand, model, manufacture_year, capacity_tons, length_mm, width_mm, height_mm, pallet_capacity, active, company_id, assigned_driver_id'
      ).order('created_at', { ascending: false }),
      supabase.from('carrier_companies').select('id, company_name'),
      supabase.from('profiles').select('id, full_name'),
      supabase.from('loads').select('vehicle_id, status').not('vehicle_id', 'is', null),
    ]);

    if (vehicleResult.error || companyResult.error || profileResult.error || loadResult.error) {
      setError(
        'Araçlar yüklenemedi: ' +
        (vehicleResult.error?.message || companyResult.error?.message || profileResult.error?.message || loadResult.error?.message)
      );
      setLoading(false);
      return;
    }

    const companies = new Map(
      (companyResult.data || []).map(item => [item.id, item.company_name])
    );
    const profiles = new Map(
      (profileResult.data || []).map(item => [item.id, item.full_name])
    );
    const activeLoadsByVehicle = new Map<string, number>();
    (loadResult.data || [])
      .filter(load => ['assigned', 'accepted', 'loading', 'in_transit'].includes(load.status))
      .forEach(load => {
        if (load.vehicle_id) {
          activeLoadsByVehicle.set(
            load.vehicle_id,
            (activeLoadsByVehicle.get(load.vehicle_id) || 0) + 1
          );
        }
      });
    const completedLoadsByVehicle = new Map<string, number>();
    (loadResult.data || [])
      .filter(load => ['delivered', 'completed'].includes(load.status))
      .forEach(load => {
        if (load.vehicle_id) {
          completedLoadsByVehicle.set(
            load.vehicle_id,
            (completedLoadsByVehicle.get(load.vehicle_id) || 0) + 1
          );
        }
      });

    setVehicles((vehicleResult.data || []).map(item => ({
      ...item,
      company_name: companies.get(item.company_id) || 'Firma bulunamadı',
      assigned_driver: item.assigned_driver_id
        ? profiles.get(item.assigned_driver_id) || 'Sürücü bulunamadı'
        : 'Atanmamış',
      active_load_count: activeLoadsByVehicle.get(item.id) || 0,
      completed_load_count: completedLoadsByVehicle.get(item.id) || 0,
    })));

    setLoading(false);
  }

  async function loadDrivers() {
    setLoading(true);
    setError('');

    const [driverResult, profileResult, companyResult, vehicleResult] = await Promise.all([
      supabase.from('drivers').select(
        'id, profile_id, phone, vehicle_id, company_id, active, is_available, gps_sharing_enabled'
      ).order('created_at', { ascending: false }),
      supabase.from('profiles').select('id, full_name'),
      supabase.from('carrier_companies').select('id, company_name'),
      supabase.from('vehicles').select('id, plate_number'),
    ]);

    if (driverResult.error || profileResult.error || companyResult.error || vehicleResult.error) {
      setError(
        'Sürücüler yüklenemedi: ' +
        (driverResult.error?.message || profileResult.error?.message ||
         companyResult.error?.message || vehicleResult.error?.message)
      );
      setLoading(false);
      return;
    }

    const profiles = new Map(
      (profileResult.data || []).map(item => [item.id, item.full_name])
    );
    const companies = new Map(
      (companyResult.data || []).map(item => [item.id, item.company_name])
    );
    const vehicles = new Map(
      (vehicleResult.data || []).map(item => [item.id, item.plate_number])
    );

    setDrivers((driverResult.data || []).map(item => ({
      ...item,
      full_name: profiles.get(item.profile_id) || 'İsimsiz sürücü',
      company_name: companies.get(item.company_id) || 'Firma bulunamadı',
      plate_number: item.vehicle_id
        ? vehicles.get(item.vehicle_id) || 'Araç bulunamadı'
        : 'Araç atanmamış',
    })));

    setLoading(false);
  }

  async function loadCompanies() {
    setLoading(true);
    setError('');

    const [companyResult, profileResult, vehicleResult, driverResult] = await Promise.all([
      supabase.from('carrier_companies').select(
        'id, owner_profile_id, company_name, company_email, company_phone, approval_status, carrier_level'
      ).order('created_at', { ascending: false }),
      supabase.from('profiles').select('id, full_name'),
      supabase.from('vehicles').select('id, company_id'),
      supabase.from('drivers').select('id, company_id, active'),
    ]);

    if (companyResult.error || profileResult.error || vehicleResult.error || driverResult.error) {
      setError(
        'Firmalar yüklenemedi: ' +
        (companyResult.error?.message || profileResult.error?.message ||
         vehicleResult.error?.message || driverResult.error?.message)
      );
      setLoading(false);
      return;
    }

    const profiles = new Map(
      (profileResult.data || []).map(item => [item.id, item.full_name])
    );

    setCompanies((companyResult.data || []).map(company => ({
      ...company,
      owner_name: profiles.get(company.owner_profile_id) || 'Firma sahibi bulunamadı',
      vehicle_count: (vehicleResult.data || []).filter(
        vehicle => vehicle.company_id === company.id
      ).length,
      driver_count: (driverResult.data || []).filter(
        driver => driver.company_id === company.id && driver.active
      ).length,
    })));

    setLoading(false);
  }

  useEffect(() => {
    if (activePage === 'Genel Bakış') {
      loadLoads();
      loadVehicles();
      loadDrivers();
    } else if (activePage === 'Taşımalar') {
      loadLoads();
      loadCompanies();
      loadVehicles();
      loadDrivers();
    } else if (activePage === 'Taşıyıcı Başvuruları') {
      loadApplications();
    } else if (activePage === 'Araçlar') {
      loadVehicles();
    } else if (activePage === 'Sürücüler') {
      loadDrivers();
    } else if (activePage === 'Taşıyıcı Firmalar') {
      loadCompanies();
    } else if (activePage === 'Ödemeler') {
      loadPayments();
    } else if (activePage === 'Belgeler') {
      loadDocuments();
    } else if (activePage === 'Canlı GPS Takibi') {
      loadLiveLocations();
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


  const mapHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
      <style>
        html, body, #map { height:100%; margin:0; padding:0; }
      </style>
    </head>
    <body>
      <div id="map"></div>
      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
      <script>
        const map = L.map('map', {
          zoomAnimation: true,
          fadeAnimation: true,
          markerZoomAnimation: true,
          inertia: true,
          inertiaDeceleration: 3000,
          inertiaMaxSpeed: 1500,
          easeLinearity: 0.2,
          zoomSnap: 0.5,
          zoomDelta: 0.5,
          bounceAtZoomLimits: false
        }).setView([39.0, 35.0], 6);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors'
        }).addTo(map);

        const locations = ${JSON.stringify(liveLocations)};
        const bounds = [];

        function safe(value) {
          return String(value ?? '').replace(/[&<>"']/g, c => ({
            '&':'&amp;', '<':'&lt;', '>':'&gt;',
            '"':'&quot;', "'":'&#39;'
          }[c]));
        }

        locations.forEach(item => {
          const lat = Number(item.latitude);
          const lng = Number(item.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

          const marker = L.marker([lat, lng]).addTo(map);
          marker.bindPopup(
            '<b>' + safe(item.plate_number) + '</b><br>' +
            safe(item.driver_name) + '<br>' +
            safe(item.company_name) + '<br>' +
            'Son kayıt: ' + safe(new Date(item.recorded_at).toLocaleString('tr-TR'))
          );
          marker.on('click', () => {
            window.ReactNativeWebView?.postMessage(JSON.stringify({
              type: 'selectVehicle',
              vehicleId: item.vehicle_id
            }));
          });
          bounds.push([lat, lng]);
        });

        if (bounds.length) map.fitBounds(bounds, {padding:[25,25], maxZoom:12});
      </script>
    </body>
    </html>
  `;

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
        <TutorialGuide role="admin" />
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
            onRefresh={() => {
              if (activePage === 'Genel Bakış') {
                loadLoads();
                loadVehicles();
                loadDrivers();
              } else if (activePage === 'Taşımalar') loadLoads();
              else if (activePage === 'Taşıyıcı Başvuruları') loadApplications();
              else if (activePage === 'Araçlar') loadVehicles();
              else if (activePage === 'Sürücüler') loadDrivers();
              else if (activePage === 'Taşıyıcı Firmalar') loadCompanies();
              else if (activePage === 'Ödemeler') loadPayments();
              else if (activePage === 'Belgeler') loadDocuments();
              else if (activePage === 'Canlı GPS Takibi') loadLiveLocations();
            }}
            tintColor="#D9A441"
          />
        }
      >
        <Text style={s.pageTitle}>{activePage}</Text>

        {activePage === 'Genel Bakış' && (
          <>
            {!!error && <Text style={s.error}>{error}</Text>}

            <View style={s.overviewStatsRow}>
              <Pressable style={s.overviewStatCard}
                onPress={() => setSelectedOverviewSection(v => v === 'assigned' ? '' : 'assigned')}>
                <Text style={s.overviewStatNumber}>
                  {vehicles.filter(v => v.active && v.active_load_count > 0).length}
                </Text>
                <Text style={s.overviewStatLabel}>Yük atanmış araç</Text>
                <Text style={s.overviewStatHint}>Detayları görüntüle</Text>
              </Pressable>

              <Pressable style={s.overviewStatCard}
                onPress={() => setSelectedOverviewSection(v => v === 'available' ? '' : 'available')}>
                <Text style={s.overviewStatNumber}>
                  {vehicles.filter(v => v.active && v.active_load_count < 2).length}
                </Text>
                <Text style={s.overviewStatLabel}>Müsait araç</Text>
                <Text style={s.overviewStatHint}>Detayları görüntüle</Text>
              </Pressable>

              <Pressable style={s.overviewStatCard}
                onPress={() => setSelectedOverviewSection(v => v === 'transit' ? '' : 'transit')}>
                <Text style={s.overviewStatNumber}>
                  {loads.filter(l => l.status === 'in_transit').length}
                </Text>
                <Text style={s.overviewStatLabel}>Taşınmakta olan yük</Text>
                <Text style={s.overviewStatHint}>Yükleri görüntüle</Text>
              </Pressable>
            </View>

            {loading && vehicles.length === 0 && loads.length === 0 &&
              <ActivityIndicator size="large" color="#D9A441" />}

            {selectedOverviewSection === 'assigned' && (
              <View style={s.card}>
                <Text style={s.cardTitle}>Yük atanmış araçlar</Text>
                {vehicles.filter(v => v.active && v.active_load_count > 0).length === 0
                  ? <Text style={s.description}>Üzerinde aktif yük bulunan araç yok.</Text>
                  : vehicles.filter(v => v.active && v.active_load_count > 0).map(vehicle => (
                    <View key={vehicle.id} style={s.overviewDetailItem}>
                      <Text style={s.cardTitle}>{vehicle.plate_number}</Text>
                      <Text style={s.detail}>Firma: {vehicle.company_name}</Text>
                      <Text style={s.detail}>Dorse: {vehicle.trailer_plate || 'Yok'}</Text>
                      <Text style={s.detail}>Araç: {[vehicle.brand, vehicle.model].filter(Boolean).join(' ') || 'Belirtilmemiş'}</Text>
                      <Text style={s.detail}>Kapasite: {vehicle.capacity_tons ?? 'Belirtilmemiş'} ton</Text>
                      <Text style={s.detail}>Sürücü: {vehicle.assigned_driver}</Text>

                      {loads.filter(l => l.vehicle_id === vehicle.id &&
                        ['assigned', 'accepted', 'loading', 'in_transit'].includes(l.status)).map(load => (
                        <View key={load.id} style={s.overviewLoadItem}>
                          <Text style={s.detail}>Yük: {load.load_number}</Text>
                          <Text style={s.detail}>
                            Güzergâh: {load.pickup_city || load.pickup_address} → {load.delivery_city || load.delivery_address}
                          </Text>
                          <Text style={s.detail}>Yük türü: {load.cargo_type || 'Belirtilmedi'}</Text>
                          <Text style={s.detail}>Tonaj: {load.tonnage ?? 'Belirtilmedi'} ton</Text>
                          <Text style={s.status}>
                            Durum: {{assigned:'Atandı', accepted:'Kabul Edildi', loading:'Yükleniyor', in_transit:'Yolda'}[load.status] || load.status}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ))}
              </View>
            )}

            {selectedOverviewSection === 'available' && (
              <View style={s.card}>
                <Text style={s.cardTitle}>Müsait araçlar</Text>
                {vehicles.filter(v => v.active && v.active_load_count < 2).length === 0
                  ? <Text style={s.description}>Müsait araç bulunmuyor.</Text>
                  : vehicles.filter(v => v.active && v.active_load_count < 2).map(vehicle => (
                    <View key={vehicle.id} style={s.overviewDetailItem}>
                      <Text style={s.cardTitle}>{vehicle.plate_number}</Text>
                      <Text style={s.detail}>Firma: {vehicle.company_name}</Text>
                      <Text style={s.detail}>Dorse: {vehicle.trailer_plate || 'Yok'}</Text>
                      <Text style={s.detail}>Marka / Model: {[vehicle.brand, vehicle.model].filter(Boolean).join(' ') || 'Belirtilmemiş'}</Text>
                      <Text style={s.detail}>Üretim yılı: {vehicle.manufacture_year || 'Belirtilmemiş'}</Text>
                      <Text style={s.detail}>Kapasite: {vehicle.capacity_tons ?? 'Belirtilmemiş'} ton</Text>
                      <Text style={s.detail}>Sürücü: {vehicle.assigned_driver}</Text>
                      <Text style={s.status}>Aktif yük: {vehicle.active_load_count}/2 · Durum: Müsait</Text>
                    </View>
                  ))}
              </View>
            )}

            {selectedOverviewSection === 'transit' && (
              <View style={s.card}>
                <Text style={s.cardTitle}>Taşınmakta olan yükler</Text>
                {loads.filter(l => l.status === 'in_transit').length === 0
                  ? <Text style={s.description}>Şu anda yolda olan yük bulunmuyor.</Text>
                  : loads.filter(l => l.status === 'in_transit').map(load => {
                    const vehicle = vehicles.find(v => v.id === load.vehicle_id);
                    const driver = drivers.find(d => d.id === load.driver_id);
                    return (
                      <View key={load.id} style={s.overviewDetailItem}>
                        <Text style={s.cardTitle}>{load.load_number}</Text>
                        <Text style={s.detail}>Firma: {load.carrier_company_name || 'Belirtilmedi'}</Text>
                        <Text style={s.detail}>Araç plakası: {vehicle?.plate_number || 'Atanmamış'}</Text>
                        <Text style={s.detail}>Sürücü: {driver?.full_name || 'Atanmamış'}</Text>
                        <Text style={s.detail}>Alış: {load.pickup_address}</Text>
                        <Text style={s.detail}>Teslimat: {load.delivery_address}</Text>
                        <Text style={s.detail}>Yük: {load.cargo_type || 'Belirtilmedi'} · {load.tonnage ?? 'Belirtilmedi'} ton</Text>
                        <Text style={s.status}>Durum: Yolda</Text>
                      </View>
                    );
                  })}
              </View>
            )}
          </>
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

        {activePage === 'Araçlar' && (
          <>
            <View style={s.summary}>
              <Text style={s.summaryNumber}>{vehicles.length}</Text>
              <Text style={s.summaryLabel}>Kayıtlı araç</Text>
            </View>

            {!!error && <Text style={s.error}>{error}</Text>}

            {loading && vehicles.length === 0 ? (
              <ActivityIndicator size="large" color="#D9A441" />
            ) : vehicles.length === 0 ? (
              <View style={s.card}>
                <Text style={s.description}>Henüz kayıtlı araç bulunmuyor.</Text>
              </View>
            ) : (
              vehicles.map(vehicle => (
                <View key={vehicle.id} style={s.card}>
                  <Text style={s.cardTitle}>{vehicle.plate_number}</Text>
                  <Text style={s.detail}>Firma: {vehicle.company_name}</Text>
                  <Text style={s.detail}>
                    Dorse plakası: {vehicle.trailer_plate || 'Yok'}
                  </Text>
                  <Text style={s.detail}>
                    Araç: {[vehicle.brand, vehicle.model].filter(Boolean).join(' ') || 'Belirtilmemiş'}
                  </Text>
                  <Text style={s.detail}>
                    Üretim yılı: {vehicle.manufacture_year || 'Belirtilmemiş'}
                  </Text>
                  <Text style={s.detail}>
                    Kapasite: {vehicle.capacity_tons ?? 'Belirtilmemiş'} ton
                  </Text>
                  <Text style={s.detail}>
                    Kasa ölçüleri: {vehicle.length_mm != null && vehicle.width_mm != null && vehicle.height_mm != null
                      ? `${(vehicle.length_mm / 1000).toFixed(2)} × ${(vehicle.width_mm / 1000).toFixed(2)} × ${(vehicle.height_mm / 1000).toFixed(2)} m`
                      : 'Belirtilmemiş'}
                  </Text>
                  <Text style={s.detail}>
                    Euro palet: {vehicle.pallet_capacity ?? 'Belirtilmemiş'} adet
                  </Text>
                  <Text style={s.detail}>
                    Sürücü: {vehicle.assigned_driver}
                  </Text>

                  {editingVehicleId === vehicle.id ? (
                    <View>
                      <Text style={s.sectionTitle}>Araç ölçülerini düzenle</Text>
                      <TextInput style={s.input} placeholder="Kasa uzunluğu (m)" value={vehicleLength} onChangeText={setVehicleLength} keyboardType="decimal-pad" />
                      <TextInput style={s.input} placeholder="Kasa genişliği (m)" value={vehicleWidth} onChangeText={setVehicleWidth} keyboardType="decimal-pad" />
                      <TextInput style={s.input} placeholder="İç yükseklik (m)" value={vehicleHeight} onChangeText={setVehicleHeight} keyboardType="decimal-pad" />
                      <TextInput style={s.input} placeholder="Euro palet kapasitesi (adet)" value={vehiclePalletCapacity} onChangeText={setVehiclePalletCapacity} keyboardType="number-pad" />
                      <View>
                        <Pressable style={s.primaryButton} onPress={() => saveVehicleDimensions(vehicle)} disabled={savingVehicle}>
                          <Text style={s.buttonText}>{savingVehicle ? 'Kaydediliyor...' : 'Ölçüleri kaydet'}</Text>
                        </Pressable>
                        <Pressable style={s.primaryButton} onPress={() => setEditingVehicleId('')}>
                          <Text style={s.buttonText}>Vazgeç</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Pressable style={s.primaryButton} onPress={() => startEditVehicle(vehicle)}>
                      <Text style={s.buttonText}>Ölçüleri düzenle</Text>
                    </Pressable>
                  )}
                  <Text style={s.status}>
                    Aktif yük: {vehicle.active_load_count}/2 · Durum: {vehicle.active_load_count >= 2 ? 'Kapasite dolu' : 'Müsait'}
                  </Text>

                  <Text style={s.sectionTitle}>Araç ilerlemesi</Text>
                  <Text style={s.detail}>
                    Tamamlanan taşıma: {vehicle.completed_load_count}
                  </Text>

                  <Text style={s.progressLabel}>
                    Kademe bakım hakkı: {Math.min(vehicle.completed_load_count, 10)}/10
                    {vehicle.completed_load_count >= 10 ? ' • Hak kazanıldı' : ''}
                  </Text>
                  <View style={s.progressTrack}>
                    <View style={[s.progressFill, {
                      width: `${Math.min(vehicle.completed_load_count / 10, 1) * 100}%`,
                    }]} />
                  </View>

                  <Text style={s.progressLabel}>
                    Sadakat programı: {Math.min(vehicle.completed_load_count, 20)}/20
                    {vehicle.completed_load_count >= 20 ? ' • Hak kazanıldı' : ''}
                  </Text>
                  <View style={s.progressTrack}>
                    <View style={[s.progressFill, {
                      width: `${Math.min(vehicle.completed_load_count / 20, 1) * 100}%`,
                    }]} />
                  </View>
                </View>
              ))
            )}
          </>
        )}

        {activePage === 'Sürücüler' && (
          <>
            <View style={s.summary}>
              <Text style={s.summaryNumber}>{drivers.length}</Text>
              <Text style={s.summaryLabel}>Kayıtlı sürücü</Text>
            </View>

            {!!error && <Text style={s.error}>{error}</Text>}

            {loading && drivers.length === 0 ? (
              <ActivityIndicator size="large" color="#D9A441" />
            ) : drivers.length === 0 ? (
              <View style={s.card}>
                <Text style={s.description}>Henüz kayıtlı sürücü bulunmuyor.</Text>
              </View>
            ) : (
              drivers.map(driver => (
                <View key={driver.id} style={s.card}>
                  <Text style={s.cardTitle}>{driver.full_name}</Text>
                  <Text style={s.detail}>Firma: {driver.company_name}</Text>
                  <Text style={s.detail}>Telefon: {driver.phone || 'Belirtilmemiş'}</Text>
                  <Text style={s.detail}>Araç plakası: {driver.plate_number}</Text>
                  <Text style={s.status}>
                    Durum: {driver.active ? 'Aktif' : 'Pasif'}
                  </Text>
                  <Text style={s.detail}>
                    Müsaitlik: {driver.is_available ? 'Müsait' : 'Müsait değil'}
                  </Text>
                  <Text style={s.detail}>
                    GPS paylaşımı: {driver.gps_sharing_enabled ? 'Açık' : 'Kapalı'}
                  </Text>
                </View>
              ))
            )}
          </>
        )}

        {activePage === 'Taşımalar' && (
          <>
            <View style={s.summary}>
              <Text style={s.summaryNumber}>{loads.length}</Text>
              <Text style={s.summaryLabel}>Toplam taşıma</Text>
            </View>

            <Pressable
              style={s.primaryButton}
              onPress={() => setShowLoadForm(!showLoadForm)}
            >
              <Text style={s.buttonText}>
                {showLoadForm ? 'FORMU KAPAT' : '+ YENİ TAŞIMA OLUŞTUR'}
              </Text>
            </Pressable>

            {showLoadForm && (
              <View style={s.card}>
                <Text style={s.cardTitle}>Yeni taşıma bilgileri</Text>

                <Text style={s.sectionTitle}>Teklif gönderilecek firma *</Text>
                {approvedCompanies.length === 0 ? (
                  <Text style={s.error}>Henüz onaylanmış taşıyıcı firma bulunamadı.</Text>
                ) : approvedCompanies.map(company => (
                  <Pressable
                    key={company.id}
                    style={[
                      s.card,
                      { borderWidth: 2, borderColor: selectedCompanyId === company.id ? '#D9A441' : '#E2E6ED' }
                    ]}
                    onPress={() => { setSelectedCompanyId(company.id); setStandardMaturityDays(company.carrier_level === 3 ? '30' : ''); }}
                  >
                    <Text style={s.cardTitle}>{company.company_name}</Text>
                    <Text style={s.muted}>{company.owner_name}</Text>
                    <Text style={s.muted}>
                      {selectedCompanyId === company.id ? '✓ Firma seçildi' : 'Seçmek için dokun'}
                    </Text>
                  </Pressable>
                ))}

                <TextInput style={s.input} placeholder="Alış şehri (örn. Bursa, Türkiye) *" value={loadPickup} onChangeText={setLoadPickup} />
                <TextInput style={s.input} placeholder="Alış tarihi ve saati (GG.AA.YYYY SS:DD) *" value={loadPickupAt} onChangeText={setLoadPickupAt} />
                <TextInput style={s.input} placeholder="Gümrük konumu" value={loadCustoms} onChangeText={setLoadCustoms} />
                <TextInput style={s.input} placeholder="Teslimat şehri (örn. Hamburg, Almanya) *" value={loadDelivery} onChangeText={setLoadDelivery} />
                <TextInput style={s.input} placeholder="Teslimat tarihi (GG.AA.YYYY) *" value={loadDeliveryAt} onChangeText={setLoadDeliveryAt} />
                <TextInput style={s.input} placeholder="Yük türü" value={loadCargoType} onChangeText={setLoadCargoType} />
                <TextInput style={s.input} placeholder="Yük açıklaması" value={loadCargoDescription} onChangeText={setLoadCargoDescription} multiline />
                <TextInput style={s.input} placeholder="Tonaj (ton)" value={loadTonnage} onChangeText={setLoadTonnage} keyboardType="decimal-pad" />
                <TextInput style={s.input} placeholder="Navlun fiyatı (EUR) *" value={loadPrice} onChangeText={setLoadPrice} keyboardType="decimal-pad" />
                <TextInput style={s.input} placeholder={approvedCompanies.find(company => company.id === selectedCompanyId)?.carrier_level === 3 ? "Seviye 3 · 30 gün" : "Standart vade (gün) — örn. 33"} value={standardMaturityDays} onChangeText={setStandardMaturityDays} keyboardType="number-pad" />
                {loadPrice.trim() !== '' && Number.isFinite(Number(loadPrice)) && Number(loadPrice) > 0 && (
                  <View style={[s.card, { marginTop: 0, marginBottom: 10 }]}>
                    <Text style={s.detail}>Standart ödeme: {Number(loadPrice).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EUR</Text>
                    {quickpayEnabled && (
                      <>
                        <Text style={{ fontWeight: '700', color: '#16834A', marginTop: 6 }}>
                          QuickPay (%6,5 indirim): {(Math.round(Number(loadPrice) * 0.935 * 100) / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EUR
                        </Text>
                        <Text style={s.muted}>Teslimat onayından itibaren 4 gün içinde ödeme</Text>
                      </>
                    )}
                  </View>
                )}
                <Pressable
                  style={[s.card, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
                  onPress={() => setQuickpayEnabled(value => !value)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>QuickPay (%6,5 indirim)</Text>
                    <Text style={s.muted}>
                      {quickpayEnabled
                        ? 'Açık: Taşıyıcı indirimli erken ödeme seçeneğini görecek.'
                        : 'Kapalı: Yalnızca standart ödeme seçeneği sunulacak.'}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: '700', color: quickpayEnabled ? '#16834A' : '#777' }}>
                    {quickpayEnabled ? 'AÇIK ✓' : 'KAPALI'}
                  </Text>
                </Pressable>

                <Pressable style={s.primaryButton} onPress={createLoad} disabled={loading}>
                  <Text style={s.buttonText}>
                    {loading ? 'KAYDEDİLİYOR...' : 'TAŞIMAYI KAYDET'}
                  </Text>
                </Pressable>
              </View>
            )}

            {!!error && <Text style={s.error}>{error}</Text>}

            {loading && loads.length === 0 ? (
              <ActivityIndicator size="large" color="#D9A441" />
            ) : loads.length === 0 ? (
              <View style={s.card}>
                <Text style={s.description}>Henüz taşıma kaydı bulunmuyor.</Text>
              </View>
            ) : (
              loads.map(load => (
                <View key={load.id} style={s.card}>
                  <Text style={s.cardTitle}>{load.load_number}</Text>
                  <Text style={s.detail}>Taşıyıcı firma: {load.carrier_company_name || 'Belirtilmedi'}</Text>
                  <Text style={s.detail}>Sürücü: {drivers.find(driver => driver.id === load.driver_id)?.full_name || (load.driver_id ? 'Sürücü bilgisi bulunamadı' : 'Henüz atanmadı')}</Text>
                  <Text style={s.detail}>Araç plakası: {vehicles.find(vehicle => vehicle.id === load.vehicle_id)?.plate_number || (load.vehicle_id ? 'Araç bilgisi bulunamadı' : 'Henüz atanmadı')}</Text>
                  <Text style={s.detail}>Alış: {load.pickup_address}</Text>
                  <Text style={s.detail}>Alış gümrüğü: {load.pickup_customs_location || 'Belirtilmedi'}</Text>
                  <Text style={s.detail}>Teslimat gümrüğü: {load.delivery_customs_location || load.customs_location || 'Belirtilmedi'}</Text>
                  <Text style={s.detail}>Teslimat: {load.delivery_address}</Text>
                  <Text style={s.detail}>Alış tarihi: {formatAdminDate(load.pickup_at, true)}</Text>
                  <Text style={s.detail}>Teslim tarihi: {formatAdminDate(load.delivery_at)}</Text>
                  <Text style={s.detail}>Ödeme koşulu: {
                    load.selected_payment_type === 'quickpay'
                      ? 'QuickPay · %6,5 indirim · 4 gün içinde ödeme'
                      : load.selected_payment_type === 'standard'
                        ? `Standart ödeme · ${load.standard_maturity_days ?? 'Belirtilmedi'} gün vade`
                        : 'Ödeme tercihi belirtilmemiş'
                  }</Text>
                  {load.selected_payment_type === 'quickpay' && load.quickpay_price !== null && (
                    <Text style={s.detail}>QuickPay tutarı: {load.quickpay_price} {load.currency}</Text>
                  )}
                  <Text style={s.detail}>Yük: {load.cargo_type || 'Belirtilmedi'}</Text>
                  <Text style={s.detail}>Açıklama: {load.cargo_description || 'Belirtilmedi'}</Text>
                  <Text style={s.detail}>Tonaj: {load.tonnage ?? 'Belirtilmedi'} ton</Text>
                  <Text style={s.detail}>Navlun: {load.agreed_price} {load.currency}</Text>
                  <Text style={s.status}>
                    Durum: {{
                      created: 'Oluşturuldu',
                      assigned: 'Atandı',
                      accepted: 'Kabul Edildi',
                      rejected: 'Reddedildi',
                      loading: 'Yükleniyor',
                      in_transit: 'Yolda',
                      delivered: 'Teslim Edildi',
                      completed: 'Tamamlandı',
                      cancelled: 'İptal Edildi',
                    }[load.status] || load.status}
                    {' · Teklif: '}
                    {{
                      created: 'Oluşturuldu',
                      pending: 'Bekliyor',
                      accepted: 'Kabul Edildi',
                      rejected: 'Reddedildi',
                      cancelled: 'İptal Edildi',
                    }[load.carrier_offer_status] || load.carrier_offer_status}
                  </Text>

                  {load.status === 'in_transit' && (
                    <Pressable
                      style={s.approveButton}
                      onPress={() => confirmDelivery(load.id)}
                      disabled={loading}
                    >
                      <Text style={s.buttonText}>TESLİMATI ONAYLA</Text>
                    </Pressable>
                  )}

                  {load.carrier_offer_status === 'accepted' && (
                    <View>
                      {['created', 'rejected', 'assigned', 'accepted', 'loading', 'in_transit'].includes(load.status) && (
                        <>
                          <Text style={s.sectionTitle}>Alış, teslimat ve gümrük adreslerini düzenle</Text>
                          <TextInput style={s.input} placeholder="Tam alış adresi" value={pickupAddressEdits[load.id] ?? load.pickup_address ?? ''} onChangeText={value => setPickupAddressEdits(prev => ({ ...prev, [load.id]: value }))} />
                          <TextInput style={s.input} placeholder="Tam teslimat adresi" value={deliveryAddressEdits[load.id] ?? load.delivery_address ?? ''} onChangeText={value => setDeliveryAddressEdits(prev => ({ ...prev, [load.id]: value }))} />
                          <TextInput style={s.input} placeholder="Alış gümrüğü (isteğe bağlı)" value={pickupCustomsLocationEdits[load.id] ?? load.pickup_customs_location ?? ''} onChangeText={value => setPickupCustomsLocationEdits(prev => ({ ...prev, [load.id]: value }))} />
                          <TextInput style={s.input} placeholder="Teslimat gümrüğü (isteğe bağlı)" value={deliveryCustomsLocationEdits[load.id] ?? load.delivery_customs_location ?? load.customs_location ?? ''} onChangeText={value => setDeliveryCustomsLocationEdits(prev => ({ ...prev, [load.id]: value }))} />
                          <Pressable style={s.primaryButton} onPress={() => saveLoadAddresses(load.id)} disabled={loading}>
                            <Text style={s.buttonText}>ADRESLERİ KAYDET</Text>
                          </Pressable>
                          {load.driver_id && (
                            <>
                              <Text style={s.muted}>
                                {load.driver_addresses_released
                                  ? 'Tam adresler sürücüye açıldı.'
                                  : 'Sürücü şu anda yalnızca şehir bilgilerini görüyor. Tam adresler onayınızı bekliyor.'}
                              </Text>
                              <Pressable
                                style={s.approveButton}
                                onPress={() => releaseDriverAddresses(load.id)}
                                disabled={loading || load.driver_addresses_released}
                              >
                                <Text style={s.buttonText}>
                                  {load.driver_addresses_released ? 'TAM ADRESLER SÜRÜCÜYE AÇILDI' : 'TAM ADRESLERİ SÜRÜCÜYE AÇ'}
                                </Text>
                              </Pressable>
                            </>
                          )}
                        </>
                      )}
                      {!load.driver_id && <Text style={s.muted}>Taşıyıcı firma sürücü ve araç atamasını kendi panelinden yapacak.</Text>}
                    </View>
                  )}
                </View>
              ))
            )}
          </>
        )}

        {activePage === 'Taşıyıcı Firmalar' && (
          <>
            <View style={s.summary}>
              <Text style={s.summaryNumber}>{companies.length}</Text>
              <Text style={s.summaryLabel}>Kayıtlı taşıyıcı firma</Text>
            </View>

            {!!error && <Text style={s.error}>{error}</Text>}

            {loading && companies.length === 0 ? (
              <ActivityIndicator size="large" color="#D9A441" />
            ) : companies.length === 0 ? (
              <View style={s.card}>
                <Text style={s.description}>Henüz kayıtlı taşıyıcı firma bulunmuyor.</Text>
              </View>
            ) : (
              companies.map(company => (
                <View key={company.id} style={s.card}>
                  <Text style={s.cardTitle}>{company.company_name}</Text>
                  <Text style={s.detail}>Firma sahibi: {company.owner_name}</Text>
                  <Text style={s.detail}>E-posta: {company.company_email || 'Belirtilmemiş'}</Text>
                  <Text style={s.detail}>Telefon: {company.company_phone || 'Belirtilmemiş'}</Text>
                  <Text style={s.detail}>
                    Araç sayısı: {company.vehicle_count}
                  </Text>
                  <Text style={s.detail}>
                    Aktif sürücü sayısı: {company.driver_count}
                  </Text>
                  <Text style={s.status}>
                    Durum: {company.approval_status === 'approved'
                      ? 'Onaylandı'
                      : company.approval_status === 'pending'
                      ? 'Onay bekliyor'
                      : company.approval_status === 'rejected'
                      ? 'Reddedildi'
                      : company.approval_status}
                  </Text>
                </View>
              ))
            )}
          </>
        )}

        {activePage === 'Ödemeler' && (
          <>
            <View style={s.summary}>
              <Text style={s.summaryNumber}>{payments.length}</Text>
              <Text style={s.summaryLabel}>Toplam ödeme kaydı</Text>
              <Text style={s.detail}>
                Bekleyen: {payments.filter(item => !item.paid).length}
              </Text>
              <Text style={s.detail}>
                Tamamlanan: {payments.filter(item => item.paid).length}
              </Text>
            </View>

            {!!error && <Text style={s.error}>{error}</Text>}

            {loading && payments.length === 0 ? (
              <ActivityIndicator size="large" color="#D9A441" />
            ) : payments.length === 0 ? (
              <View style={s.card}>
                <Text style={s.cardTitle}>Henüz ödeme kaydı yok</Text>
                <Text style={s.description}>
                  Ödeme kayıtları, taşıma teslim edildiğinde sistem tarafından
                  otomatik oluşturulur.
                </Text>
              </View>
            ) : payments.map(payment => (
              <View key={payment.id} style={s.card}>
                <Text style={s.cardTitle}>{payment.load_number}</Text>
                <Text style={s.detail}>Taşıyıcı firma: {payment.company_name}</Text>
                <Text style={s.detail}>
                  Tutar: {Number(payment.amount).toLocaleString('tr-TR')} {payment.currency}
                </Text>
                <Text style={s.status}>
                  Durum: {payment.paid ? 'Ödendi' : 'Ödeme bekliyor'}
                </Text>
                {payment.paid ? (
                  <Text style={s.detail}>
                    Ödeme tarihi: {payment.paid_at
                      ? new Date(payment.paid_at).toLocaleString('tr-TR')
                      : 'Belirtilmemiş'}
                  </Text>
                ) : (
                  <Pressable
                    style={s.approveButton}
                    onPress={() => markPaymentPaid(payment.id)}
                  >
                    <Text style={s.buttonText}>ÖDEMEYİ TAMAMLA</Text>
                  </Pressable>
                )}
              </View>
            ))}
          </>
        )}

        {activePage === 'Belgeler' && (
          <>
            <View style={s.summary}>
              <Text style={s.summaryNumber}>{documents.length}</Text>
              <Text style={s.summaryLabel}>Onay bekleyen belge</Text>
            </View>


            {Boolean(error) && <Text style={s.error}>{error}</Text>}

            {loading && documents.length === 0 ? (
              <ActivityIndicator size='large' color='#D9A441' />
            ) : documents.length === 0 ? (
              <View style={s.card}>
                <Text style={s.description}>İncelenmeyi bekleyen belge bulunmuyor.</Text>
              </View>
            ) : (
              documents.map(document => (
                <View key={document.id} style={s.card}>
                  <Text style={s.cardTitle}>{document.load_number}</Text>
                  <Text style={s.detail}>Sürücü: {document.driver_name}</Text>
                  <Text style={s.detail}>Aşama: {document.stage}</Text>
                  <Text style={s.detail}>Belge türü: {document.evidence_type}</Text>
                  <Text style={s.detail}>
                    Yüklenme: {new Date(document.uploaded_at).toLocaleString('tr-TR')}
                  </Text>

                  {document.invoice_amount !== null && (
                    <Text style={s.status}>
                      Fatura: {document.invoice_amount} {document.invoice_currency || 'EUR'}
                      {document.invoice_matches_agreed === false ? ' · Navlun tutarı farklı' : ''}
                    </Text>
                  )}

                  <Pressable style={s.primaryButton} onPress={() => openDocument(document.file_path)}>
                    <Text style={s.buttonText}>BELGEYİ AÇ</Text>
                  </Pressable>

                  <TextInput
                    style={s.input}
                    placeholder='Ret gerekçesi (reddetmek için zorunlu)'
                    placeholderTextColor='#68768A'
                    value={documentReasons[document.id] || ''}
                    onChangeText={value => setDocumentReasons(previous => ({
                      ...previous,
                      [document.id]: value,
                    }))}
                    multiline
                  />

                  <View style={s.actions}>
                    <Pressable
                      style={s.approveButton}
                      onPress={() => reviewDocument(document.id, 'approved')}
                      disabled={loading}
                    >
                      <Text style={s.buttonText}>ONAYLA</Text>
                    </Pressable>
                    <Pressable
                      style={s.rejectButton}
                      onPress={() => reviewDocument(document.id, 'rejected')}
                      disabled={loading}
                    >
                      <Text style={s.buttonText}>REDDET</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </>
        )}

        {activePage === 'Canlı GPS Takibi' && (
          <>
            <View style={s.card}>
              <Text style={s.cardTitle}>Canlı araç haritası</Text>
              <Text style={s.description}>
                Aktif seferinde GPS takibini açmış araçların son gönderdiği konumlar.
              </Text>
              <WebView
                originWhitelist={['*']}
                source={{ html: mapHtml }}
                javaScriptEnabled
                domStorageEnabled
                scrollEnabled={false}
                bounces={false}
                overScrollMode="never"
                androidLayerType="hardware"
                onMessage={(event) => {
                  try {
                    const message = JSON.parse(event.nativeEvent.data);
                    if (message.type === 'selectVehicle' &&
                        liveLocations.some(item => item.vehicle_id === message.vehicleId)) {
                      setSelectedMapVehicleId(message.vehicleId);
                    }
                  } catch {
                    // Geçersiz WebView mesajı yok sayılır.
                  }
                }}
                style={{ height: 360, marginTop: 14, borderRadius: 10 }}
              />
              {(() => {
                const selected = liveLocations.find(item => item.vehicle_id === selectedMapVehicleId);
                if (!selected) return null;
                const mapUrl = `https://www.google.com/maps/search/?api=1&query=${Number(selected.latitude)},${Number(selected.longitude)}`;
                return (
                  <View style={[s.card, { marginTop: 12, marginBottom: 0 }]}>
                    <Text style={s.cardTitle}>{selected.plate_number}</Text>
                    <Text style={s.detail}>Sürücü: {selected.driver_name}</Text>
                    <Text style={s.detail}>Firma: {selected.company_name}</Text>
                    <Text style={s.detail}>Son konum: {new Date(selected.recorded_at).toLocaleString('tr-TR')}</Text>
                    <Pressable
                      style={s.primaryButton}
                      onPress={() => Share.share({
                        title: `Lunaris - ${selected.plate_number}`,
                        message: `Araç: ${selected.plate_number}\nSürücü: ${selected.driver_name}\nSon konum: ${new Date(selected.recorded_at).toLocaleString('tr-TR')}\nKonum: ${mapUrl}`
                      })}
                    >
                      <Text style={s.buttonText}>KONUMU PAYLAŞ</Text>
                    </Pressable>
                  </View>
                );
              })()}
              <Text style={s.detail}>
                Haritada görünen araç: {liveLocations.length}
              </Text>
              <Pressable
                style={s.primaryButton}
                onPress={loadLiveLocations}
                disabled={loading}
              >
                <Text style={s.buttonText}>
                  {loading ? 'YÜKLENİYOR...' : 'KONUMLARI YENİLE'}
                </Text>
              </Pressable>
            </View>

            {Boolean(error) && <Text style={s.error}>{error}</Text>}

            {liveLocations.map(item => (
              <View key={item.vehicle_id} style={s.card}>
                <Text style={s.cardTitle}>{item.plate_number}</Text>
                <Text style={s.detail}>Sürücü: {item.driver_name}</Text>
                <Text style={s.detail}>Firma: {item.company_name}</Text>
                <Text style={s.detail}>
                  Son konum: {new Date(item.recorded_at).toLocaleString('tr-TR')}
                </Text>
                <Text style={s.detail}>
                  Koordinat: {Number(item.latitude).toFixed(5)}, {Number(item.longitude).toFixed(5)}
                </Text>
              </View>
            ))}

            {!loading && liveLocations.length === 0 && (
              <View style={s.card}>
                <Text style={s.description}>
                  Henüz GPS konumu alınmadı. Sürücü aktif seferinde GPS takibini başlattığında araç burada görünecek.
                </Text>
              </View>
            )}
          </>
        )}

        {activePage === 'Ayarlar' && (
          <View style={s.card}>
            <Text style={s.cardTitle}>Sistem ayarları</Text>
            <Text style={s.description}>
              Sistem ayarları ve bakım modu yönetimi bir sonraki aşamada
              bağlanacak.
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
  sectionTitle: { color: '#10243E', fontSize: 14, fontWeight: '800', marginBottom: 10 },
  muted: { color: '#68768A', fontSize: 12, marginBottom: 5 },
  input: {
    backgroundColor: '#F7F8FA',
    borderWidth: 1,
    borderColor: '#D9DEE7',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: '#10243E',
    fontSize: 14,
    marginBottom: 10,
  },
  description: { color: '#68768A', fontSize: 14, lineHeight: 21 },
  detail: { color: '#526176', fontSize: 13, marginBottom: 7 },
  progressLabel: { color: '#10243E', fontSize: 12, fontWeight: '700', marginTop: 9, marginBottom: 6 },
  progressTrack: { height: 9, backgroundColor: '#E7EBF1', borderRadius: 6, overflow: 'hidden', marginBottom: 8 },
  progressFill: { height: '100%', backgroundColor: '#D9A441', borderRadius: 6 },
  status: { color: '#B17D20', fontSize: 13, fontWeight: '800', marginTop: 5, marginBottom: 10 },
  summary: { backgroundColor: '#FFFFFF', padding: 18, borderRadius: 12, marginBottom: 15 },
  summaryNumber: { color: '#10243E', fontSize: 30, fontWeight: '900' },
  summaryLabel: { color: '#68768A', fontSize: 13, marginTop: 3 },
  overviewStatsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginBottom: 14 },
  overviewStatCard: { flexGrow: 1, flexBasis: '30%', minWidth: 96, backgroundColor: '#FFFFFF', borderRadius: 12, paddingVertical: 16, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', elevation: 3 },
  overviewStatNumber: { color: '#10243E', fontSize: 28, fontWeight: '900', marginBottom: 7 },
  overviewStatLabel: { color: '#10243E', fontSize: 12, fontWeight: '800', textAlign: 'center', minHeight: 32 },
  overviewStatHint: { color: '#526176', opacity: 1, fontSize: 10, textAlign: 'center', marginTop: 7 },
  overviewDetailItem: { borderTopWidth: 1, borderTopColor: '#E4E8EF', paddingTop: 13, marginTop: 10 },
  overviewLoadItem: { backgroundColor: '#F3F6FA', borderRadius: 8, padding: 10, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  primaryButton: { backgroundColor: '#10243E', padding: 14, borderRadius: 9, marginTop: 18 },
  approveButton: { flex: 1, backgroundColor: '#18794E', padding: 13, borderRadius: 8, alignItems: 'center' },
  rejectButton: { flex: 1, backgroundColor: '#B42318', padding: 13, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#FFFFFF', fontWeight: '800', textAlign: 'center', fontSize: 13 },
  error: { color: '#B42318', marginBottom: 12 },
  notice: { color: '#18794E', marginBottom: 12, fontWeight: '700' },
});
