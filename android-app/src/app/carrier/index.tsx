import { useEffect, useState } from 'react';
import {View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Pressable,
  RefreshControl,
  Alert,
  Modal,
  TextInput,
  Share} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';
import { useTranslations } from '../../i18n/translations';
import { useLanguage } from '../../i18n/LanguageContext';
import LanguageSelector from '../../components/LanguageSelector';
import TutorialGuide from '../../components/TutorialGuide';
import PanelDrawer from '../../components/PanelDrawer';
import * as Notifications from 'expo-notifications';
import { WebView } from 'react-native-webview';

type CompanyVehicle = {
  id: string;
  plate_number: string;
  trailer_plate: string | null;
  brand: string | null;
  model: string | null;
  capacity_tons: number | null;
  registration_serial?: string | null;
  manufacture_year?: number | null;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  pallet_capacity: number | null;
  active_load_count: number;
};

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
  load_id: string | null;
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
  active_load_count?: number;
  has_pending_preassignment?: boolean;
  current_active_load_id?: string | null;
  current_active_vehicle_id?: string | null;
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
  standard_maturity_days: number | null;
  quickpay_enabled: boolean;
  quickpay_price: number | null;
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
  quickpay_enabled: boolean;
  quickpay_price: number | null;
  selected_payment_type: string;
  standard_maturity_days: number | null;
  agreed_price: number;
  currency: string;
  status: string;
  created_at: string;
};

export default function CarrierScreen() {
  const router = useRouter();
  const { language } = useLanguage();
  const t = useTranslations(language);

  const [checking, setChecking] = useState(true);
  const [carrierLevel, setCarrierLevel] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [completedLoads, setCompletedLoads] = useState<CompletedCarrierLoad[]>([]);
  const [loadTab, setLoadTab] = useState<'active' | 'expired' | 'history'>('active');
  const [selectedHistoryLoad, setSelectedHistoryLoad] = useState<CompletedCarrierLoad | null>(null);
  const [selectedExpiredOffer, setSelectedExpiredOffer] = useState<Offer | null>(null);
  const [showPendingOffers, setShowPendingOffers] = useState(false);
  const [showAcceptedOffers, setShowAcceptedOffers] = useState(false);
  const [expandedAcceptedLoadId, setExpandedAcceptedLoadId] = useState<string | null>(null);
  const [expandedDriverId, setExpandedDriverId] = useState<string | null>(null);
  const [driverPanelTab, setDriverPanelTab] = useState<'drivers' | 'invite'>('drivers');
  const [highlightedLoadId, setHighlightedLoadId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submittingId, setSubmittingId] = useState('');
  const [removingExpiredOfferId, setRemovingExpiredOfferId] = useState('');
  const [rejectingOffer, setRejectingOffer] = useState<Offer | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [showVehicleMap, setShowVehicleMap] = useState(false);
  const [liveLocations, setLiveLocations] = useState<LiveVehicleLocation[]>([]);
  const [selectedMapVehicleId, setSelectedMapVehicleId] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [companyVehicles, setCompanyVehicles] = useState<CompanyVehicle[]>([]);
  const [vehicleLoyalty, setVehicleLoyalty] = useState<VehicleLoyalty[]>([]);
  const [loyaltyLoading, setLoyaltyLoading] = useState(false);
  const [showLoyaltyDetails, setShowLoyaltyDetails] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [selectedMaintenanceVehicleId, setSelectedMaintenanceVehicleId] = useState<string | null>(null);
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
  const [vehicleLength, setVehicleLength] = useState('');
  const [vehicleWidth, setVehicleWidth] = useState('');
  const [vehicleHeight, setVehicleHeight] = useState('');
  const [vehiclePalletCapacity, setVehiclePalletCapacity] = useState('');

  async function loadCompanyLiveLocations() {
    setGpsLoading(true);
    try {
      const { data, error: fetchError } = await supabase.rpc(
        'get_my_company_vehicle_locations'
      );
      if (fetchError) throw fetchError;
      setLiveLocations((data ?? []) as LiveVehicleLocation[]);
    } catch (e) {
      Alert.alert(
        t.gpsError,
        e instanceof Error ? e.message : t.gpsStartFailed
      );
    } finally {
      setGpsLoading(false);
    }
  }

  async function loadCompanyVehicles(companyId: string | null) {
    if (!companyId) return;

    const [vehicleResult, loadResult] = await Promise.all([
      supabase
        .from("vehicles")
        .select("id, plate_number, trailer_plate, brand, model, capacity_tons, registration_serial, manufacture_year, length_mm, width_mm, height_mm, pallet_capacity")
        .eq("company_id", companyId)
        .eq("active", true)
        .order("created_at", { ascending: false }),
      supabase
        .from("loads")
        .select("vehicle_id")
        .eq("carrier_company_id", companyId)
        .in("status", ["assigned", "accepted", "loading", "in_transit"])
        .not("vehicle_id", "is", null),
    ]);

    if (vehicleResult.error) {
      setError(t.vehicleLoadError + ": " + vehicleResult.error.message);
      return;
    }

    if (loadResult.error) {
      setError("Araçların aktif yük bilgisi alınamadı: " + loadResult.error.message);
      return;
    }

    const loadCounts: Record<string, number> = {};

    (loadResult.data || []).forEach(load => {
      if (load.vehicle_id) {
        loadCounts[load.vehicle_id] = (loadCounts[load.vehicle_id] || 0) + 1;
      }
    });

    const vehicles = (vehicleResult.data || []).map(vehicle => ({
      ...vehicle,
      active_load_count: loadCounts[vehicle.id] || 0,
    })) as CompanyVehicle[];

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
      setError(t.loyaltyLoadError + ': ' + loyaltyError.message);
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
      setError(t.driversLoadError + ': ' + driversError.message);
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
      setError(t.assignmentError + ': ' + assignmentError.message);
    } else if (data?.success) {
      setNotice(
        vehicleId
          ? t.vehicleAssigned
          : t.assignmentRemoved
      );
      await loadCompanyDrivers();
    } else {
      setError(t.assignmentVerifyError);
    }

    setAssigningDriverId(null);
  }

  async function assignDriverAndVehicle(loadId: string, loadNumber: string) {
    const driverProfileId = selectedLoadDrivers[loadId];
    const vehicleId = selectedLoadVehicles[loadId];

    if (!driverProfileId || !vehicleId) {
      Alert.alert(t.missingSelection, t.selectDriverVehicle);
      return;
    }

    setAssigningDriverId(loadId);
    setError('');
    setNotice('');

    const rpcName =
      carrierLevel === 3
        ? 'assign_my_carrier_load_to_driver'
        : 'claim_multi_carrier_load_for_driver';

    const { error: assignmentError } = await supabase.rpc(rpcName, {
      p_load_id: loadId,
      p_driver_profile_id: driverProfileId,
      p_vehicle_id: vehicleId,
    });

    if (assignmentError) {
      setError(t.driverVehicleAssignError + ': ' + assignmentError.message);
    } else {
      setNotice(`${loadNumber} ${t.loadAssigned}`);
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
      setError(t.offersLoadError + ': ' + offersResult.error.message);
    } else {
      setOffers((offersResult.data || []) as Offer[]);
    }

    if (historyResult.error) {
      setError(previous =>
        (previous ? previous + '\\n' : '') +
        t.historyLoadError + ': ' + historyResult.error.message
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

        let level: number | null = null;

        if (profile.company_id) {
          const { data: company, error: companyError } = await supabase
            .from('carrier_companies')
            .select('carrier_level')
            .eq('id', profile.company_id)
            .single();

          if (companyError) throw companyError;
          level = company?.carrier_level ?? null;
        }

        if (active) {
          setCarrierLevel(level);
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
    reason: string | null = null,
    paymentOption: 'standard' | 'quickpay' = 'standard'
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
        p_payment_option: paymentOption,
      }
    );

    if (rpcError) {
      setError(t.operationError + ': ' + rpcError.message);
    } else {
      setNotice(
        accept
          ? `${offer.load_number} ${t.loadAccepted}`
          : `${offer.load_number} ${t.loadRejected}`
      );

      setRejectingOffer(null);
      setRejectionReason('');
      await loadOffers();
    }

    setSubmittingId('');
  }

  async function removeExpiredOffer(offer: Offer) {
    setRemovingExpiredOfferId(offer.load_id);
    setError('');
    setNotice('');

    try {
      const { error: rpcError } = await supabase.rpc(
        'remove_expired_carrier_offer',
        { p_load_id: offer.load_id }
      );

      if (rpcError) {
        setError(t.expiredOfferRemoveFailed + ': ' + rpcError.message);
        return;
      }

      setNotice(`${offer.load_number} ${t.expiredOfferRemoved}`);
      setSelectedExpiredOffer(null);
      await loadOffers();
    } catch (e) {
      setError(
        t.expiredOfferRemoveFailed + ': ' +
        (e instanceof Error ? e.message : String(e))
      );
    } finally {
      setRemovingExpiredOfferId('');
    }
  }

  function confirmRemoveExpiredOffer(offer: Offer) {
    Alert.alert(
      t.removeExpiredOfferTitle,
      `${offer.load_number} - ${t.removeExpiredOfferQuestion}`,
      [
        { text: t.giveUp, style: 'cancel' },
        {
          text: t.removeExpiredOffer,
          style: 'destructive',
          onPress: () => void removeExpiredOffer(offer),
        },
      ]
    );
  }

  function confirmAccept(offer: Offer) {
    const quickpayAvailable =
      offer.quickpay_enabled && offer.quickpay_price !== null;

    if (quickpayAvailable) {
      Alert.alert(
        'Ödeme tercihini seç',
        `${offer.load_number}\n\nStandart ödeme: ${Number(offer.agreed_price).toLocaleString('tr-TR')} ${offer.currency}${offer.standard_maturity_days != null ? ` — ${offer.standard_maturity_days} gün vade` : ''}\nQuickPay (%6,5 indirim): ${Number(offer.quickpay_price).toLocaleString('tr-TR')} ${offer.currency}`,
        [
          { text: t.giveUp, style: 'cancel' },
          {
            text: 'Standart kabul et',
            onPress: () => {
              void respondToOffer(offer, true, null, 'standard');
            },
          },
          {
            text: 'QuickPay kabul et',
            onPress: () => {
              void respondToOffer(offer, true, null, 'quickpay');
            },
          },
        ]
      );
      return;
    }

    Alert.alert(
      t.acceptOfferTitle,
      `${offer.load_number} ${t.acceptOfferQuestion} ${offer.agreed_price} ${offer.currency}`,
      [
        { text: t.giveUp, style: 'cancel' },
        {
          text: 'Kabul et',
          onPress: () => {
            void respondToOffer(offer, true, null, 'standard');
          },
        },
      ]
    );
  }

  function submitRejection() {
    if (!rejectingOffer) return;

    if (rejectionReason.trim().length < 3) {
      Alert.alert(t.missingSelection, t.rejectReasonRequired);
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
      Alert.alert(t.missingSelection, t.driverDetailsRequired);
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
      setError(t.inviteCreateError + ': ' + rpcError.message);
      return;
    }

    const invitation = Array.isArray(data) ? data[0] : data;

    if (!invitation?.invitation_token) {
      setError(t.inviteCodeError);
      return;
    }

    setDriverInviteToken(invitation.invitation_token);
    setNotice(t.inviteCreated);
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
    setVehicleLength(vehicle.length_mm ? (vehicle.length_mm / 1000).toString() : '');
    setVehicleWidth(vehicle.width_mm ? (vehicle.width_mm / 1000).toString() : '');
    setVehicleHeight(vehicle.height_mm ? (vehicle.height_mm / 1000).toString() : '');
    setVehiclePalletCapacity(vehicle.pallet_capacity?.toString() || '');
    setVehicleFormVisible(true);
  }

  function confirmDeactivateVehicle(vehicle: CompanyVehicle) {
    Alert.alert(
      t.deactivateVehicleTitle,
      `${vehicle.plate_number} ${t.deactivateVehicleQuestion}`,
      [
        { text: t.giveUp, style: 'cancel' },
        {
          text: t.deactivate,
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
      setError(t.sessionMissing);
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('company_id, role, active')
      .eq('id', user.id)
      .single();

    if (profileError || !profile?.company_id || profile.role !== 'carrier' || !profile.active) {
      setVehicleSaving(false);
      setError(t.carrierVerifyError);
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
      setError(t.deactivateError + ': ' + updateError.message);
      return;
    }

    if (selectedVehicleId === vehicle.id) {
      setSelectedVehicleId('');
    }

    setNotice(t.vehicleDeactivated);
    await loadCompanyVehicles(profile.company_id);
  }

  async function createCompanyVehicle() {
    const plate = vehiclePlate.trim().toUpperCase();
    const capacity = Number(vehicleCapacity.replace(',', '.'));
    const year = Number(vehicleYear);

    if (!plate) {
      Alert.alert(t.missingSelection, t.plateRequired);
      return;
    }

    if (!vehicleCapacity || !Number.isFinite(capacity) || capacity <= 0) {
      Alert.alert(t.missingSelection, t.invalidTonnage);
      return;
    }

    if (vehicleYear && (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear())) {
      Alert.alert(t.missingSelection, t.invalidYear);
      return;
    }

    const dimensionValues = [vehicleLength, vehicleWidth, vehicleHeight];
    const hasAnyDimension = dimensionValues.some(value => value.trim() !== '') || vehiclePalletCapacity.trim() !== '';
    const dimensionsValid = dimensionValues.every(value => {
      const parsed = Number(value.replace(',', '.'));
      return value.trim() !== '' && Number.isFinite(parsed) && parsed > 0;
    });
    const palletCapacity = Number(vehiclePalletCapacity);
    const palletValid = vehiclePalletCapacity.trim() !== '' && Number.isInteger(palletCapacity) && palletCapacity > 0;

    if ((!editingVehicleId || hasAnyDimension) && (!dimensionsValid || !palletValid)) {
      Alert.alert('Eksik veya geçersiz araç ölçüsü', 'Uzunluk, genişlik, iç yükseklik ve Euro palet kapasitesini eksiksiz girin.');
      return;
    }

    setVehicleSaving(true);
    setError('');
    setNotice('');

    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      setVehicleSaving(false);
      setError(t.sessionMissing);
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('company_id, role, active')
      .eq('id', user.id)
      .single();

    if (profileError || !profile?.company_id || profile.role !== 'carrier' || !profile.active) {
      setVehicleSaving(false);
      setError(t.carrierVerifyError);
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
      ...(hasAnyDimension || !editingVehicleId ? {
        length_mm: Math.round(Number(vehicleLength.replace(',', '.')) * 1000),
        width_mm: Math.round(Number(vehicleWidth.replace(',', '.')) * 1000),
        height_mm: Math.round(Number(vehicleHeight.replace(',', '.')) * 1000),
        pallet_capacity: palletCapacity,
      } : {}),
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
      setError(t.vehicleSaveError + ': ' + saveError.message);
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
    setVehicleLength('');
    setVehicleWidth('');
    setVehicleHeight('');
    setVehiclePalletCapacity('');
    setVehicleFormVisible(false);
    setNotice(wasEditing ? t.vehicleUpdated : t.vehicleAdded);
    await loadCompanyVehicles(profile.company_id);
  }

  const carrierMapHtml = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>html,body,#map{height:100%;margin:0;padding:0}</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
const locations = ${JSON.stringify(liveLocations)};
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
}).setView([39, 35], 5);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '© OpenStreetMap'
}).addTo(map);
const bounds = [];
locations.forEach(item => {
  const point = [item.latitude, item.longitude];
  bounds.push(point);
  const popup = document.createElement('div');
  const plate = document.createElement('strong');
  plate.textContent = item.plate_number || '';
  const driver = document.createElement('div');
  driver.textContent = item.driver_name || '';
  const time = document.createElement('div');
  time.textContent = new Date(item.recorded_at).toLocaleString();
  popup.append(plate, driver, time);
  const marker = L.marker(point).addTo(map).bindPopup(popup);
  marker.on('click', () => {
    window.ReactNativeWebView?.postMessage(JSON.stringify({
      type: 'selectVehicle',
      vehicleId: item.vehicle_id
    }));
  });
});
if (bounds.length) map.fitBounds(bounds, {padding: [25, 25]});
</script>
</body>
</html>`;

  if (checking) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color="#D9A441" />
      </View>
    );
  }

  const isOfferExpired = (offer: Offer) =>
    offer.offer_status === 'pending' &&
    !!offer.response_deadline &&
    new Date(offer.response_deadline).getTime() <= Date.now();

  const expiredOffers = offers.filter(isOfferExpired);

  const pendingOffers = offers.filter(
    item => item.offer_status === 'pending' && !isOfferExpired(item)
  );

  const acceptedOffers = offers.filter(
    item => item.offer_status === 'accepted'
  );

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Pressable style={s.menuButton} onPress={() => setDrawerVisible(true)}>
          <Text style={s.menuButtonText}>☰</Text>
        </Pressable>
        <Text style={s.brand}>LUNARIS GROUP</Text>
        <Text style={s.headerTitle}>{t.carrierPanel}</Text>
        <Text style={s.headerSub}>{t.systemSubtitle}</Text>
        <LanguageSelector />
        <TutorialGuide role="carrier" />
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
          <Pressable
            style={[s.summaryCard, showPendingOffers && s.summaryCardActive]}
            onPress={() => {
              setShowPendingOffers(value => !value);
              setShowAcceptedOffers(false);
            }}
          >
            <Text style={s.summaryNumber}>{pendingOffers.length}</Text>
            <Text style={s.summaryLabel}>{t.pendingOffers}</Text>
            <Text style={s.summaryToggle}>{showPendingOffers ? '▲' : '▼'}</Text>
          </Pressable>

          <Pressable
            style={[s.summaryCard, showAcceptedOffers && s.summaryCardActive]}
            onPress={() => {
              setShowAcceptedOffers(value => !value);
              setShowPendingOffers(false);
            }}
          >
            <Text style={s.summaryNumber}>{acceptedOffers.length}</Text>
            <Text style={s.summaryLabel}>{t.acceptedSummary}</Text>
            <Text style={s.summaryToggle}>{showAcceptedOffers ? '▲' : '▼'}</Text>
          </Pressable>
        </View>

{<View style={s.offerCard}>
  <Pressable
    style={s.acceptButton}
    onPress={() => {
      const opening = !showVehicleMap;
      setShowVehicleMap(opening);
      if (opening) void loadCompanyLiveLocations();
    }}
  >
    <Text style={s.buttonText}>
      {showVehicleMap ? t.close : t.trackMyVehicles}
    </Text>
  </Pressable>

  {showVehicleMap && (
    <View style={{ marginTop: 14 }}>
      <View style={s.sectionHeader}>
        <Text style={s.sectionTitle}>{t.vehicleMapTitle}</Text>
        <Pressable onPress={() => void loadCompanyLiveLocations()}>
          <Text style={s.refreshText}>{t.refreshLocations}</Text>
        </Pressable>
      </View>
      <Text style={s.detail}>
        {t.vehicleLocationCount}: {liveLocations.length}
      </Text>
      {gpsLoading ? (
        <ActivityIndicator color="#D9A441" style={{ margin: 20 }} />
      ) : liveLocations.length === 0 ? (
        <Text style={s.detail}>{t.noVehicleLocations}</Text>
      ) : (
        <WebView
          originWhitelist={['*']}
          source={{ html: carrierMapHtml }}
          style={{ height: 340, marginTop: 10, borderRadius: 10 }}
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
        />
      )}
      {(() => {
        const selected = liveLocations.find(item => item.vehicle_id === selectedMapVehicleId);
        if (selected === undefined) return null;
        const mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + Number(selected.latitude) + ',' + Number(selected.longitude);
        return (
          <View style={[s.offerCard, { marginTop: 12 }]}>
            <Text style={s.sectionTitle}>{selected.plate_number}</Text>
            <Text style={s.detail}>Sürücü: {selected.driver_name}</Text>
            <Text style={s.detail}>Son konum: {new Date(selected.recorded_at).toLocaleString()}</Text>
            <Pressable style={s.acceptButton} onPress={() => Share.share({
              title: 'Lunaris - ' + selected.plate_number,
              message: ['Araç: ' + selected.plate_number, 'Sürücü: ' + selected.driver_name, 'Son konum: ' + new Date(selected.recorded_at).toLocaleString(), 'Konum: ' + mapUrl].join(String.fromCharCode(10))
            })}>
              <Text style={s.buttonText}>KONUMU PAYLAŞ</Text>
            </Pressable>
          </View>
        );
      })()}
    </View>
  )}
</View>}

<View style={s.offerCard}>
  <Pressable
    onPress={() => router.push('/carrier/announcements')}
    style={{
      backgroundColor: '#FFF9EC',
      borderColor: '#F0DDAF',
      borderWidth: 1,
      borderRadius: 12,
      padding: 16,
    }}
  >
    <Text style={{ color: '#172B4D', fontSize: 17, fontWeight: '800' }}>
      📢 {({
        tr: 'BİLGİLENDİRMELER',
        en: 'ANNOUNCEMENTS',
        ro: 'INFORMĂRI',
        bg: 'ИНФОРМАЦИЯ',
        pl: 'INFORMACJE',
      })[language]}
    </Text>
    <Text style={{ color: '#596579', fontSize: 13, marginTop: 6 }}>
      {({
        tr: 'Taşıyıcı çalışma modeli ve koşulları',
        en: 'Carrier working models and conditions',
        ro: 'Modele și condiții de colaborare pentru transportatori',
        bg: 'Модели и условия за работа на превозвачите',
        pl: 'Modele współpracy i warunki dla przewoźników',
      })[language]}
    </Text>
    <Text style={{ color: '#B78322', fontWeight: '800', marginTop: 10 }}>
      {({
        tr: 'DETAYLARI GÖR  ›',
        en: 'VIEW DETAILS  ›',
        ro: 'VEZI DETALII  ›',
        bg: 'ВИЖТЕ ПОДРОБНОСТИ  ›',
        pl: 'ZOBACZ SZCZEGÓŁY  ›',
      })[language]}
    </Text>
  </Pressable>
</View>

{carrierLevel === 1 && (
  <View style={s.offerCard}>
    <Pressable
      onPress={() => router.push('/carrier/availability')}
      style={{
        backgroundColor: '#FFF9EC',
        borderColor: '#F0DDAF',
        borderWidth: 1,
        borderRadius: 12,
        padding: 16,
      }}
    >
      <Text style={{ color: '#172B4D', fontSize: 17, fontWeight: '800' }}>
        🚛 {({
          tr: 'BOŞ ARAÇ BİLDİRİMİ',
          en: 'VEHICLE AVAILABILITY',
          ro: 'DISPONIBILITATE VEHICUL',
          bg: 'СВОБОДЕН АВТОМОБИЛ',
          pl: 'DOSTĘPNOŚĆ POJAZDU',
        })[language]}
      </Text>
      <Text style={{ color: '#596579', fontSize: 13, marginTop: 6 }}>
        {({
          tr: 'Müsait olacak aracınızın plakasını, ülkesini, şehrini ve tarihini bildirin.',
          en: 'Report your vehicle plate, country, city and availability date.',
          ro: 'Raportați numărul, țara, orașul și data disponibilității vehiculului.',
          bg: 'Посочете регистрационния номер, държавата, града и датата на наличност.',
          pl: 'Podaj numer rejestracyjny, kraj, miasto i datę dostępności pojazdu.',
        })[language]}
      </Text>
      <Text style={{ color: '#B78322', fontWeight: '800', marginTop: 10 }}>
        {({
          tr: 'BİLDİRİM OLUŞTUR  ›',
          en: 'CREATE REPORT  ›',
          ro: 'CREAȚI RAPORT  ›',
          bg: 'СЪЗДАЙТЕ СЪОБЩЕНИЕ  ›',
          pl: 'UTWÓRZ ZGŁOSZENIE  ›',
        })[language]}
      </Text>
    </Pressable>
  </View>
)}

<View style={s.offerCard}>
  <View style={s.sectionHeader}>
    <Text style={s.sectionTitle}>{t.myVehicles}</Text>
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
      setVehicleLength('');
      setVehicleWidth('');
      setVehicleHeight('');
      setVehiclePalletCapacity('');
    }}>
      <Text style={s.refreshText}>
        {vehicleFormVisible ? t.cancel : t.addVehicleButton}
      </Text>
    </Pressable>
  </View>

  {vehicleFormVisible && (
    <View>
      <TextInput value={vehiclePlate} onChangeText={setVehiclePlate} placeholder={t.vehiclePlate} autoCapitalize="characters" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleTrailerPlate} onChangeText={setVehicleTrailerPlate} placeholder={t.trailerPlate} autoCapitalize="characters" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleBrand} onChangeText={setVehicleBrand} placeholder={t.brand} style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleModel} onChangeText={setVehicleModel} placeholder={t.model} style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleSerial} onChangeText={setVehicleSerial} placeholder={t.registrationSerial} style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleYear} onChangeText={setVehicleYear} placeholder={t.manufactureYear} keyboardType="number-pad" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleCapacity} onChangeText={setVehicleCapacity} placeholder={t.capacityInput} keyboardType="decimal-pad" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleLength} onChangeText={setVehicleLength} placeholder="Kasa uzunluğu (m)" keyboardType="decimal-pad" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleWidth} onChangeText={setVehicleWidth} placeholder="Kasa genişliği (m)" keyboardType="decimal-pad" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehicleHeight} onChangeText={setVehicleHeight} placeholder="İç yükseklik (m)" keyboardType="decimal-pad" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <TextInput value={vehiclePalletCapacity} onChangeText={setVehiclePalletCapacity} placeholder="Euro palet kapasitesi (adet)" keyboardType="number-pad" style={s.reasonInput} placeholderTextColor="#8994A3" />
      <Pressable style={s.acceptButton} disabled={vehicleSaving} onPress={() => void createCompanyVehicle()}>
        {vehicleSaving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.buttonText}>{editingVehicleId ? t.updateVehicle : t.saveVehicle}</Text>}
      </Pressable>
    </View>
  )}

  {companyVehicles.length > 0 && (
    <Pressable
      style={s.loyaltyBox}
      disabled={loyaltyLoading}
      onPress={() => setShowLoyaltyDetails(true)}
    >
      <View style={s.sectionHeader}>
        <Text style={s.loyaltyTitle}>{t.loyaltyProgram}</Text>
        <Text style={s.refreshText}>DETAYLAR ›</Text>
      </View>
      {loyaltyLoading ? (
        <ActivityIndicator color="#D9A441" />
      ) : (() => {
        const totalCompleted = companyVehicles.reduce((sum, vehicle) => {
          const item = vehicleLoyalty.find(row => row.vehicle_id === vehicle.id);
          return sum + (item?.completed_load_count ?? 0);
        }, 0);
        const totalTarget = companyVehicles.length * 20;
        const progress = totalTarget > 0
          ? Math.min(100, (totalCompleted / totalTarget) * 100)
          : 0;

        return (
          <>
            <Text style={s.loyaltyCount}>
              {totalCompleted} / {totalTarget} {t.completedLoadCount}
            </Text>
            <View style={s.loyaltyTrack}>
              <View style={[s.loyaltyProgress, { width: `${progress}%` }]} />
            </View>
            <Text style={s.loyaltyInfo}>Araçların ayrı ayrı ilerlemesini görmek için dokun.</Text>
          </>
        );
      })()}
    </Pressable>
  )}

  {companyVehicles.length === 0 ? (
    <Text style={s.emptyText}>{t.noActiveVehicles}</Text>
  ) : (
    companyVehicles.map(vehicle => (
      <View key={vehicle.id} style={s.driverCard}>
        <Text style={s.vehicleOptionText}>{vehicle.plate_number}</Text>
        <Text style={s.detail}>{vehicle.brand || ''} {vehicle.model || ''}</Text>
        <Text style={s.detail}>{t.capacity}: {vehicle.capacity_tons ?? '-'} ton</Text>
        <Text style={s.detail}>Kasa: {vehicle.length_mm ? (vehicle.length_mm / 1000).toFixed(2) : '-'} × {vehicle.width_mm ? (vehicle.width_mm / 1000).toFixed(2) : '-'} × {vehicle.height_mm ? (vehicle.height_mm / 1000).toFixed(2) : '-'} m</Text>
        <Text style={s.detail}>Euro palet: {vehicle.pallet_capacity ?? '-'} adet</Text>
        {!!vehicle.trailer_plate && <Text style={s.detail}>{t.trailer}: {vehicle.trailer_plate}</Text>}

        <Pressable
          style={s.vehicleOption}
          onPress={() => startEditVehicle(vehicle)}
        >
          <Text style={s.vehicleSelectedText}>{t.editVehicle}</Text>
        </Pressable>
        <Pressable
          style={s.vehicleOption}
          disabled={vehicleSaving}
          onPress={() => confirmDeactivateVehicle(vehicle)}
        >
          <Text style={s.vehicleSelectedText}>{t.deactivateVehicle}</Text>
        </Pressable>
      </View>
    ))
  )}
</View>

<View style={s.loadTabs}>
  <Pressable
    style={[s.loadTab, driverPanelTab === 'drivers' && s.loadTabActive]}
    onPress={() => setDriverPanelTab('drivers')}
  >
    <Text style={[s.loadTabText, driverPanelTab === 'drivers' && s.loadTabTextActive]}>
      {t.myDrivers}
    </Text>
  </Pressable>
  <Pressable
    style={[s.loadTab, driverPanelTab === 'invite' && s.loadTabActive]}
    onPress={() => setDriverPanelTab('invite')}
  >
    <Text style={[s.loadTabText, driverPanelTab === 'invite' && s.loadTabTextActive]}>
      {t.inviteDriver}
    </Text>
  </Pressable>
</View>

{driverPanelTab === 'invite' && (
<View style={s.offerCard}>
  <Text style={s.sectionTitle}>{t.inviteDriver}</Text>

  <TextInput
    value={driverName}
    onChangeText={setDriverName}
    placeholder={t.driverName}
    style={s.reasonInput}
    placeholderTextColor="#8994A3"
  />

  <Text style={s.sectionTitle}>{t.vehicleForDriver}</Text>
  {companyVehicles.length === 0 ? (
    <Text style={s.emptyText}>{t.noActiveVehicle}</Text>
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
          <Text style={s.vehicleSelectedText}>{t.selected}</Text>
        )}
      </Pressable>
    ))
  )}

  <TextInput
    value={driverEmail}
    onChangeText={setDriverEmail}
    placeholder={t.driverEmail}
    keyboardType="email-address"
    autoCapitalize="none"
    style={s.reasonInput}
    placeholderTextColor="#8994A3"
  />

  <TextInput
    value={driverPhone}
    onChangeText={setDriverPhone}
    placeholder={t.optionalPhone}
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
      <Text style={s.buttonText}>{t.createDriverInvite}</Text>
    )}
  </Pressable>

  {!!driverInviteToken && (
    <View style={s.emptyCard}>
      <Text style={s.emptyTitle}>{t.driverInviteCode}</Text>
      <Text selectable style={s.detail}>{driverInviteToken}</Text>
      <Text style={s.infoText}>
        {t.inviteCodeInfo}
      </Text>
    </View>
  )}
</View>
)}

{driverPanelTab === 'drivers' && (
        <View style={s.offerCard}>
          <View style={s.sectionHeader}>
            <Text style={s.sectionTitle}>{t.myDrivers}</Text>
            <Pressable onPress={() => void loadCompanyDrivers()}>
              <Text style={s.refreshText}>{t.refresh}</Text>
            </Pressable>
          </View>

          {driversLoading ? (
            <ActivityIndicator size="small" color="#D9A441" />
          ) : companyDrivers.length === 0 ? (
            <Text style={s.emptyText}>
              {t.noRegisteredDrivers}
            </Text>
          ) : (
            companyDrivers.map(driver => (
              <View key={driver.profile_id} style={s.driverCard}>
                <Pressable
                  onPress={() => setExpandedDriverId(current => current === driver.profile_id ? null : driver.profile_id)}
                  style={s.offerTop}
                >
                  <Text style={s.vehicleOptionText}>
                    {driver.full_name || t.unnamedDriver}
                  </Text>
                  <Text style={s.summaryToggle}>
                    {expandedDriverId === driver.profile_id ? '▲' : '▼'}
                  </Text>
                </Pressable>

                {expandedDriverId === driver.profile_id && (
                  <>
                {!!driver.phone && (
                  <Text style={s.detail}>{t.phoneLabel}: {driver.phone}</Text>
                )}
                <Text style={s.detail}>
                  {t.vehicleLabel}: {driver.plate_number || t.notAssignedYet}
                </Text>
                <Text style={s.driverStatus}>
                  {driver.active
                    ? driver.is_available
                      ? t.activeAvailable
                      : t.activeUnavailable
                    : t.passive}
                </Text>

                {driver.active && (
                  <View style={{ marginTop: 12 }}>
                    <Text style={s.detail}>{t.assignVehicle}</Text>

                    {companyVehicles.length === 0 ? (
                      <Text style={s.emptyText}>
                        {t.noAssignableVehicle}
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
                            {driver.vehicle_id === vehicle.id ? t.assignedUpper : ''}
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
                          {t.removeVehicleAssignment}
                        </Text>
                      </Pressable>
                    )}

                    {assigningDriverId === driver.profile_id && (
                      <ActivityIndicator color="#D9A441" />
                    )}
                  </View>
                )}
                  </>
                )}
              </View>
            ))
          )}
        </View>
)}
        {!!error && <Text style={s.error}>{error}</Text>}
        {!!notice && <Text style={s.notice}>{notice}</Text>}

        <View style={s.loadTabs}>
          <Pressable
            style={[s.loadTab, loadTab === 'active' && s.loadTabActive]}
            onPress={() => setLoadTab('active')}
          >
            <Text style={[s.loadTabText, loadTab === 'active' && s.loadTabTextActive]}>
              {t.activeLoadsCount} ({pendingOffers.length + acceptedOffers.length})
            </Text>
          </Pressable>
          <Pressable
            style={[s.loadTab, loadTab === 'expired' && s.loadTabActive]}
            onPress={() => setLoadTab('expired')}
          >
            <Text style={[s.loadTabText, loadTab === 'expired' && s.loadTabTextActive]}>
              {t.expiredOffers} ({expiredOffers.length})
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
        {showPendingOffers && (
        <>
        <View style={s.sectionHeader}>
          <Text style={s.sectionTitle}>{t.newLoadOffers}</Text>
          <Pressable onPress={() => void loadOffers()}>
            <Text style={s.refreshText}>{t.refresh}</Text>
          </Pressable>
        </View>

        {loading && offers.length === 0 ? (
          <ActivityIndicator size="large" color="#D9A441" />
        ) : pendingOffers.length === 0 ? (
          <View style={s.emptyCard}>
            <Text style={s.emptyTitle}>{t.noPendingOffers}</Text>
            <Text style={s.emptyText}>
              {t.noNewOffersInfo}
            </Text>
          </View>
        ) : (
          pendingOffers.map(offer => (
            <View key={offer.load_id} style={[s.offerCard, highlightedLoadId === offer.load_id && s.highlightedOfferCard]}>
              <View style={s.offerTop}>
                <Text style={s.loadNumber}>{offer.load_number}</Text>
                <Text style={s.pendingBadge}>{t.awaitingResponse}</Text>
              </View>

              <Text style={s.price}>
                {Number(offer.agreed_price).toLocaleString('tr-TR')} {offer.currency}
              </Text>
              <Text style={s.priceLabel}>{t.offeredFreight}</Text>
              {offer.standard_maturity_days != null && (
                <Text style={s.detail}>{offer.standard_maturity_days} gün vade</Text>
              )}
              {offer.quickpay_enabled && offer.quickpay_price !== null && (
                <View style={{ marginTop: 8, padding: 10, borderRadius: 8, backgroundColor: '#EAF7EF' }}>
                  <Text style={{ fontWeight: '700', color: '#16834A' }}>
                    QuickPay (%6,5 indirim): {Number(offer.quickpay_price).toLocaleString('tr-TR')} {offer.currency}
                  </Text>
                  <Text style={s.detail}>Teslimat onayından itibaren 4 gün içinde ödeme</Text>
                </View>
              )}

              <View style={s.line} />

              <Text style={s.detailLabel}>{t.pickupCity}</Text>
              <Text style={s.detail}>{offer.pickup_address}</Text>

              <Text style={s.detailLabel}>{t.deliveryCity}</Text>
              <Text style={s.detail}>{offer.delivery_address}</Text>

              {!!offer.customs_location && (
                <>
                  <Text style={s.detailLabel}>{t.customs}</Text>
                  <Text style={s.detail}>{offer.customs_location}</Text>
                </>
              )}

              {!!offer.cargo_type && (
                <Text style={s.detail}>
                  {t.cargoTypeLabel} {offer.cargo_type}
                </Text>
              )}

              {!!offer.cargo_description && (
                <Text style={s.detail}>
                  {t.descriptionLabel} {offer.cargo_description}
                </Text>
              )}

              {offer.tonnage !== null && (
                <Text style={s.detail}>
                  Tonaj: {offer.tonnage} ton
                </Text>
              )}

              {!!offer.pickup_at && (
                <Text style={s.detail}>
                  {t.loadingDateLabel} {new Date(offer.pickup_at).toLocaleString(language === 'tr' ? 'tr-TR' : language === 'ro' ? 'ro-RO' : language === 'bg' ? 'bg-BG' : language === 'pl' ? 'pl-PL' : 'en-GB')}
                </Text>
              )}

              {!!offer.delivery_at && <Text style={s.detail}>Teslimat tarihi: {new Date(offer.delivery_at).toLocaleDateString(({ tr: "tr-TR", en: "en-GB", ro: "ro-RO", bg: "bg-BG", pl: "pl-PL" } as const)[language])}</Text>}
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
                    <Text style={s.buttonText}>{t.accept}</Text>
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
                  <Text style={s.rejectButtonText}>{t.reject}</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
        </>
        )}

        {showAcceptedOffers && (
        <>
        <Text style={s.sectionTitle}>{t.acceptedLoadsTitle}</Text>

        {acceptedOffers.length === 0 ? (
          <View style={s.emptyCard}>
            <Text style={s.emptyText}>
              {t.noAcceptedLoadsInfo}
            </Text>
          </View>
        ) : (
          acceptedOffers.map(offer => {
            const availableDrivers = companyDrivers.filter(
              driver => driver.active && driver.is_available
            );
            const selectedDriver = availableDrivers.find(
              driver => driver.profile_id === selectedLoadDrivers[offer.load_id]
            );
            const selectableVehicles = !selectedDriver
              ? []
              : selectedDriver.active_load_count === 1
                ? companyVehicles.filter(
                    vehicle => vehicle.id === selectedDriver.current_active_vehicle_id
                  )
                : selectedDriver.active_load_count === 0
                  ? companyVehicles.filter(vehicle => vehicle.active_load_count === 0)
                  : [];
            return (
              <View key={offer.load_id} style={[s.acceptedCard, highlightedLoadId === offer.load_id && s.highlightedOfferCard]}>
                <Pressable
                  onPress={() => setExpandedAcceptedLoadId(current => current === offer.load_id ? null : offer.load_id)}
                >
                  <View style={s.offerTop}>
                    <Text style={s.loadNumber}>{offer.load_number}</Text>
                    <Text style={s.acceptedBadge}>{t.acceptedUpper}</Text>
                  </View>
                  <Text style={s.price}>
                    {Number(offer.agreed_price).toLocaleString('tr-TR')} {offer.currency}
                  </Text>
                  <Text style={s.detail}>
                    {offer.pickup_address} → {offer.delivery_address}
                  </Text>
                  <Text style={s.summaryToggle}>
                    {expandedAcceptedLoadId === offer.load_id ? '▲' : '▼'}
                  </Text>
                </Pressable>

                {expandedAcceptedLoadId === offer.load_id && (
                  <>
                {!!offer.pickup_customs_location && (
                  <Text style={s.infoText}>{t.pickupCustomsLabel} {offer.pickup_customs_location}</Text>
                )}
                {!!(offer.delivery_customs_location || offer.customs_location) && (
                  <Text style={s.infoText}>{t.deliveryCustomsLabel} {offer.delivery_customs_location || offer.customs_location}</Text>
                )}

                <Text style={[s.detailLabel, { marginTop: 14 }]}>{t.selectDriver}</Text>
                {availableDrivers.length === 0 ? (
                  <Text style={s.infoText}>{t.noAvailableDrivers}</Text>
                ) : availableDrivers.map(driver => (
                  <Pressable
                    key={driver.profile_id}
                    onPress={() => {
                      setSelectedLoadDrivers(prev => ({ ...prev, [offer.load_id]: driver.profile_id }));
                      setSelectedLoadVehicles(prev => {
                        const next = { ...prev };
                        delete next[offer.load_id];
                        return next;
                      });
                    }}
                    style={{
                      padding: 11,
                      marginTop: 6,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: selectedLoadDrivers[offer.load_id] === driver.profile_id ? '#D9A441' : '#D9DEE7',
                      backgroundColor: '#FFFFFF',
                    }}
                  >
                    <Text style={s.detail}>
                      {selectedLoadDrivers[offer.load_id] === driver.profile_id ? '✓ ' : ''}
                      {driver.full_name || t.unnamedDriver}
                      {driver.phone ? ` · ${driver.phone}` : ''}
                    </Text>
                  </Pressable>
                ))}

                <Text style={[s.detailLabel, { marginTop: 14 }]}>{t.selectVehicle}</Text>
                {!selectedDriver ? (
                  <Text style={s.infoText}>Önce bir sürücü seçin.</Text>
                ) : selectableVehicles.length === 0 ? (
                  <Text style={s.infoText}>
                    {selectedDriver.active_load_count === 1
                      ? 'Bu sürücünün mevcut seferine bağlı uygun araç bulunamadı.'
                      : 'Bu sürücü için boş araç bulunamadı.'}
                  </Text>
                ) : (
                  <>
                    {selectedDriver.active_load_count === 1 && (
                      <Text style={s.infoText}>
                        Bu atama mevcut teslimat onaylanana kadar sıradaki yük olarak bekleyecek.
                      </Text>
                    )}
                    {selectableVehicles.map(vehicle => (
                      <Pressable
                        key={vehicle.id}
                        onPress={() => setSelectedLoadVehicles(prev => ({ ...prev, [offer.load_id]: vehicle.id }))}
                        style={{
                          padding: 11,
                          marginTop: 6,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: selectedLoadVehicles[offer.load_id] === vehicle.id ? '#D9A441' : '#D9DEE7',
                          backgroundColor: '#FFFFFF',
                        }}
                      >
                        <Text style={s.detail}>
                          {selectedLoadVehicles[offer.load_id] === vehicle.id ? '✓ ' : ''}
                          {vehicle.plate_number}
                          {vehicle.brand || vehicle.model ? ` · ${[vehicle.brand, vehicle.model].filter(Boolean).join(' ')}` : ''}
                          {' · Aktif yük: '}{vehicle.active_load_count}/2
                        </Text>
                      </Pressable>
                    ))}
                  </>
                )}

                <Pressable
                  disabled={
                    assigningDriverId === offer.load_id ||
                    !selectedLoadDrivers[offer.load_id] ||
                    !selectedLoadVehicles[offer.load_id] ||
                    availableDrivers.length === 0 ||
                    selectableVehicles.length === 0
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
                      selectableVehicles.length === 0
                        ? '#E9EDF3'
                        : '#FFFFFF',
                  }}
                >
                  {assigningDriverId === offer.load_id ? (
                    <ActivityIndicator color="#10243E" />
                  ) : (
                    <Text style={{ color: '#10243E', fontWeight: '800' }}>
                      {t.assignDriverVehicleUpper}
                    </Text>
                  )}
                </Pressable>
                  </>
                )}
              </View>
            );
          })
        )}
        </>
        )}
          </>
        ) : loadTab === 'expired' ? (
          <View>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>{t.expiredOffers}</Text>
              <Pressable onPress={() => void loadOffers()}>
                <Text style={s.refreshText}>{t.refresh}</Text>
              </Pressable>
            </View>
            {expiredOffers.length === 0 ? (
              <View style={s.emptyCard}>
                <Text style={s.emptyTitle}>{t.noExpiredOffers}</Text>
              </View>
            ) : (
              expiredOffers.map(offer => (
                <Pressable
                  key={offer.load_id}
                  style={s.historyRow}
                  onPress={() => setSelectedExpiredOffer(offer)}
                >
                  <View style={s.historyRowTop}>
                    <Text style={s.historyNumber}>{offer.load_number}</Text>
                    <Text style={s.historyStatus}>{t.expiredOffers}</Text>
                  </View>
                  <Text style={s.historyRoute} numberOfLines={1}>
                    {offer.pickup_address} → {offer.delivery_address}
                  </Text>
                  <Text style={s.historyMeta}>
                    {offer.response_deadline
                      ? new Date(offer.response_deadline).toLocaleString('tr-TR')
                      : t.unspecified}
                    {' · '}
                    {Number(offer.agreed_price).toLocaleString('tr-TR')} {offer.currency}
                  </Text>
                </Pressable>
              ))
            )}
          </View>
        ) : (
          <View>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>{t.completedHistory}</Text>
              <Pressable onPress={() => void loadOffers()}>
                <Text style={s.refreshText}>{t.refresh}</Text>
              </Pressable>
            </View>
            {loading && completedLoads.length === 0 ? (
              <ActivityIndicator size="large" color="#D9A441" />
            ) : completedLoads.length === 0 ? (
              <View style={s.emptyCard}>
                <Text style={s.emptyTitle}>{t.noDeliveredLoads}</Text>
                <Text style={s.emptyText}>
                  {t.completedHistoryInfo}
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
                      {load.status === 'completed' ? t.completedUpper : t.deliveredUpper}
                    </Text>
                  </View>
                  <Text style={s.historyRoute} numberOfLines={1}>
                    {load.pickup_address || t.noPickupAddress} → {load.delivery_address || t.noDeliveryAddress}
                  </Text>
                  <Text style={s.historyMeta}>
                    {load.delivery_at
                      ? new Date(load.delivery_at).toLocaleDateString('tr-TR')
                      : t.noDeliveryDate}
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
              <Text style={s.modalTitle}>{t.loadDetails}</Text>
              {!!selectedHistoryLoad && (
                <>
                  <Text style={s.historyNumber}>{selectedHistoryLoad.load_number}</Text>
                  <Text style={s.historyStatus}>
                    {selectedHistoryLoad.status === 'completed' ? t.completedUpper : t.deliveredUpper}
                  </Text>

                  <Text style={s.detailLabel}>{t.pickupAddressTitle}</Text>
                  <Text style={s.detail}>{selectedHistoryLoad.pickup_address || t.unspecified}</Text>

                  <Text style={s.detailLabel}>{t.deliveryAddressTitle}</Text>
                  <Text style={s.detail}>{selectedHistoryLoad.delivery_address || t.unspecified}</Text>

                  {!!selectedHistoryLoad.customs_location && <>
                    <Text style={s.detailLabel}>{t.customs}</Text>
                    <Text style={s.detail}>{selectedHistoryLoad.customs_location}</Text>
                  </>}

                  {!!selectedHistoryLoad.cargo_type && <>
                    <Text style={s.detailLabel}>{t.cargoTypeTitle}</Text>
                    <Text style={s.detail}>{selectedHistoryLoad.cargo_type}</Text>
                  </>}

                  {!!selectedHistoryLoad.cargo_description && <>
                    <Text style={s.detailLabel}>{t.cargoDescriptionTitle}</Text>
                    <Text style={s.detail}>{selectedHistoryLoad.cargo_description}</Text>
                  </>}

                  {selectedHistoryLoad.tonnage !== null && <>
                    <Text style={s.detailLabel}>{t.tonnageTitle}</Text>
                    <Text style={s.detail}>{selectedHistoryLoad.tonnage} ton</Text>
                  </>}

                  <Text style={s.detailLabel}>{t.loadingDateTitle}</Text>
                  <Text style={s.detail}>
                    {selectedHistoryLoad.pickup_at
                      ? new Date(selectedHistoryLoad.pickup_at).toLocaleString('tr-TR')
                      : t.unspecified}
                  </Text>

                  <Text style={s.detailLabel}>{t.deliveryDateTitle}</Text>
                  <Text style={s.detail}>
                    {selectedHistoryLoad.delivery_at
                      ? new Date(selectedHistoryLoad.delivery_at).toLocaleDateString(({ tr: "tr-TR", en: "en-GB", ro: "ro-RO", bg: "bg-BG", pl: "pl-PL" } as const)[language])
                      : t.unspecified}
                  </Text>

                  <Text style={s.detailLabel}>Ödeme koşulu</Text>
                  {selectedHistoryLoad.selected_payment_type === 'quickpay' ? (
                    <>
                      <Text style={s.detail}>QuickPay · %6,5 indirim · 4 gün içinde ödeme</Text>
                      {selectedHistoryLoad.quickpay_price !== null && (
                        <Text style={s.detail}>
                          QuickPay tutarı: {Number(selectedHistoryLoad.quickpay_price).toLocaleString('tr-TR')} {selectedHistoryLoad.currency}
                        </Text>
                      )}
                    </>
                  ) : selectedHistoryLoad.selected_payment_type === 'standard' ? (
                    <Text style={s.detail}>
                      Standart ödeme · {selectedHistoryLoad.standard_maturity_days ?? 'Belirtilmedi'} gün vade
                    </Text>
                  ) : (
                    <Text style={s.detail}>Ödeme tercihi belirtilmemiş</Text>
                  )}

                  <Text style={s.detailLabel}>{t.agreedFreight}</Text>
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
              <Text style={s.buttonText}>{t.close}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={selectedExpiredOffer !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedExpiredOffer(null)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.historyModalCard}>
            <ScrollView>
              <Text style={s.modalTitle}>{t.loadDetails}</Text>
              {!!selectedExpiredOffer && (
                <>
                  <Text style={s.historyNumber}>{selectedExpiredOffer.load_number}</Text>
                  <Text style={s.historyStatus}>{t.expiredOffers}</Text>

                  <Text style={s.detailLabel}>{t.pickupAddressTitle}</Text>
                  <Text style={s.detail}>{selectedExpiredOffer.pickup_address || t.unspecified}</Text>

                  <Text style={s.detailLabel}>{t.deliveryAddressTitle}</Text>
                  <Text style={s.detail}>{selectedExpiredOffer.delivery_address || t.unspecified}</Text>

                  {!!selectedExpiredOffer.customs_location && <>
                    <Text style={s.detailLabel}>{t.customs}</Text>
                    <Text style={s.detail}>{selectedExpiredOffer.customs_location}</Text>
                  </>}

                  {!!selectedExpiredOffer.cargo_type && <>
                    <Text style={s.detailLabel}>{t.cargoTypeTitle}</Text>
                    <Text style={s.detail}>{selectedExpiredOffer.cargo_type}</Text>
                  </>}

                  {!!selectedExpiredOffer.cargo_description && <>
                    <Text style={s.detailLabel}>{t.cargoDescriptionTitle}</Text>
                    <Text style={s.detail}>{selectedExpiredOffer.cargo_description}</Text>
                  </>}

                  {selectedExpiredOffer.tonnage !== null && <>
                    <Text style={s.detailLabel}>{t.tonnageTitle}</Text>
                    <Text style={s.detail}>{selectedExpiredOffer.tonnage} ton</Text>
                  </>}

                  <Text style={s.detailLabel}>{t.loadingDateTitle}</Text>
                  <Text style={s.detail}>
                    {selectedExpiredOffer.pickup_at
                      ? new Date(selectedExpiredOffer.pickup_at).toLocaleString('tr-TR')
                      : t.unspecified}
                  </Text>

                  <Text style={s.detailLabel}>{t.deliveryDateTitle}</Text>
                  <Text style={s.detail}>
                    {selectedExpiredOffer.delivery_at
                      ? new Date(selectedExpiredOffer.delivery_at).toLocaleDateString(({ tr: "tr-TR", en: "en-GB", ro: "ro-RO", bg: "bg-BG", pl: "pl-PL" } as const)[language])
                      : t.unspecified}
                  </Text>

                  <Text style={s.detailLabel}>{t.responseDeadlineTitle}</Text>
                  <Text style={s.detail}>
                    {selectedExpiredOffer.response_deadline
                      ? new Date(selectedExpiredOffer.response_deadline).toLocaleString('tr-TR')
                      : t.unspecified}
                  </Text>

                  <Text style={s.detailLabel}>{t.agreedFreight}</Text>
                  <Text style={s.historyPrice}>
                    {Number(selectedExpiredOffer.agreed_price).toLocaleString('tr-TR')} {selectedExpiredOffer.currency}
                  </Text>
                </>
              )}
            </ScrollView>
            {!!selectedExpiredOffer && (
              <Pressable
                style={[
                  s.historyCloseButton,
                  { backgroundColor: '#B42318' },
                ]}
                disabled={removingExpiredOfferId === selectedExpiredOffer.load_id}
                onPress={() => confirmRemoveExpiredOffer(selectedExpiredOffer)}
              >
                <Text style={s.buttonText}>
                  {removingExpiredOfferId === selectedExpiredOffer.load_id
                    ? t.loading
                    : t.removeExpiredOffer}
                </Text>
              </Pressable>
            )}
            <Pressable
              style={s.historyCloseButton}
              onPress={() => setSelectedExpiredOffer(null)}
            >
              <Text style={s.buttonText}>{t.close}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <PanelDrawer
        visible={drawerVisible}
        onClose={() => setDrawerVisible(false)}
        onAnnouncements={() => router.push('/carrier/announcements')}
        onLoyaltyProgram={() => router.push('/carrier/announcements')}
        onLoyaltyProgress={() => setShowLoyaltyDetails(true)}
        showFreight
        onFreight={() => router.push('/carrier/freight')}
      />

      <Modal
        visible={showLoyaltyDetails}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLoyaltyDetails(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.historyModalCard}>
            <ScrollView>
              <Text style={s.modalTitle}>{t.loyaltyProgram}</Text>
              {companyVehicles.map(vehicle => {
                const loyalty = vehicleLoyalty.find(
                  item => item.vehicle_id === vehicle.id
                );

                return (
                  <View key={vehicle.id} style={s.loyaltyBox}>
                    <Text style={s.loyaltyTitle}>{vehicle.plate_number}</Text>
                    {loyalty ? (
                      <>
                        <Text style={s.loyaltyCount}>
                          {loyalty.completed_load_count} / 20 {t.completedLoadCount}
                        </Text>
                        <View style={s.loyaltyTrack}>
                          <View
                            style={[
                              s.loyaltyProgress,
                              { width: `${loyalty.progress_count * 5}%` },
                            ]}
                          />
                          <View style={s.maintenanceMarker} />
                        </View>
                        <Pressable
                          style={s.maintenanceStageButton}
                          onPress={() => setSelectedMaintenanceVehicleId(
                            selectedMaintenanceVehicleId === vehicle.id ? null : vehicle.id
                          )}
                        >
                          <Text style={s.maintenanceStageText}>
                            {t.maintenanceStage} · {loyalty.completed_load_count >= 10 ? t.maintenanceUnlocked : t.maintenanceLocked}
                          </Text>
                        </Pressable>
                        {selectedMaintenanceVehicleId === vehicle.id && (
                          <View style={s.maintenanceDetailsBox}>
                            <Text style={s.maintenanceDetailsTitle}>{t.maintenanceStage}</Text>
                            <Text style={s.maintenanceDetailsText}>{t.maintenanceDetails}</Text>
                          </View>
                        )}
                        {loyalty.is_eligible ? (
                          <Text style={s.loyaltySuccess}>{t.loyaltyCongratsText}</Text>
                        ) : (
                          <Text style={s.loyaltyInfo}>
                            {t.loyaltyRemainingText} {20 - loyalty.completed_load_count} {t.loadsRemaining}
                          </Text>
                        )}
                      </>
                    ) : (
                      <Text style={s.loyaltyInfo}>{t.loyaltyInfoMissing}</Text>
                    )}
                  </View>
                );
              })}
            </ScrollView>
            <Pressable
              style={s.historyCloseButton}
              onPress={() => setShowLoyaltyDetails(false)}
            >
              <Text style={s.buttonText}>{t.close}</Text>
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
            <Text style={s.modalTitle}>{t.rejectOfferTitle}</Text>
            <Text style={s.modalDescription}>
              {rejectingOffer?.load_number} {t.rejectReasonForLoad}
            </Text>

            <TextInput
              value={rejectionReason}
              onChangeText={setRejectionReason}
              placeholder={t.rejectReasonPlaceholder}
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
                <Text style={s.cancelText}>{t.cancelUpper}</Text>
              </Pressable>

              <Pressable
                style={s.rejectButton}
                disabled={!!submittingId}
                onPress={submitRejection}
              >
                <Text style={s.buttonText}>{t.send}</Text>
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
  summaryCardActive: { borderColor: '#D9A441', backgroundColor: '#FFF9EA' },
  summaryToggle: { color: '#68768A', fontSize: 11, fontWeight: '900', marginTop: 7 },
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
  maintenanceMarker: {
    position: 'absolute',
    left: '50%',
    top: 0,
    bottom: 0,
    width: 3,
    marginLeft: -1.5,
    backgroundColor: '#10243E',
  },
  maintenanceStageButton: {
    alignSelf: 'flex-start',
    marginTop: 9,
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 7,
    backgroundColor: '#FFF1CC',
  },
  maintenanceStageText: {
    color: '#805B12',
    fontSize: 10,
    fontWeight: '900',
  },
  maintenanceDetailsBox: {
    marginTop: 9,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#F5F8FC',
    borderWidth: 1,
    borderColor: '#DCE5EF',
  },
  maintenanceDetailsTitle: {
    color: '#10243E',
    fontSize: 11,
    fontWeight: '900',
    marginBottom: 6,
  },
  maintenanceDetailsText: {
    color: '#526174',
    fontSize: 11,
    lineHeight: 17,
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
