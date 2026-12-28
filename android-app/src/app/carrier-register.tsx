import { useState } from 'react';
import { useRouter } from 'expo-router';
import {Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View} from 'react-native';
import { supabase } from '../lib/supabase';
import { useTranslations } from '../i18n/translations';
import { useLanguage } from '../i18n/LanguageContext';
import {
  savePendingCarrierApplication,
  clearPendingCarrierApplication,
} from '../lib/carrierApplicationDraft';

type Vehicle = {
  plate: string;
  capacity: string;
  trailerPlate: string;
  registrationSerial: string;
  make: string;
  model: string;
  year: string;
  length: string;
  width: string;
  height: string;
  palletCapacity: string;
};

const emptyVehicle = (): Vehicle => ({
  plate: '',
  capacity: '',
  trailerPlate: '',
  registrationSerial: '',
  make: '',
  model: '',
  year: '',
  length: '',
  width: '',
  height: '',
  palletCapacity: '',
});

export default function CarrierRegisterScreen() {
  const router = useRouter();
  const { language } = useLanguage();
  const t = useTranslations(language);

  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [vehicles, setVehicles] = useState<Vehicle[]>([emptyVehicle()]);
  const [loading, setLoading] = useState(false);

  const updateVehicle = (index: number, field: keyof Vehicle, value: string) => {
    setVehicles(current =>
      current.map((vehicle, i) =>
        i === index ? { ...vehicle, [field]: value } : vehicle
      )
    );
  };

  const addVehicle = () => {
    if (vehicles.length >= 3) return;
    setVehicles(current => [...current, emptyVehicle()]);
  };

  const removeVehicle = (index: number) => {
    if (vehicles.length <= 1) return;
    setVehicles(current => current.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    if (!companyName.trim() || !contactName.trim() || !email.trim() || !phone.trim()) {
      Alert.alert(t.missingInfoTitle, t.companyContactRequired);
      return;
    }

    if (vehicles.some(v => !v.plate.trim() || !v.capacity.trim())) {
      Alert.alert(t.missingVehicleInfo, t.vehiclePlateCapacityRequired);
      return;
    }

    if (vehicles.some(v => !Number.isFinite(Number(v.capacity)) || Number(v.capacity) <= 0)) {
      Alert.alert(t.invalidCapacityTitle, t.validCapacityRequired);
      return;
    }

    if (vehicles.some(v =>
      ![v.length, v.width, v.height].every(value =>
        value.trim() !== '' && Number.isFinite(Number(value.replace(',', '.'))) && Number(value.replace(',', '.')) > 0
      ) ||
      !v.palletCapacity.trim() ||
      !Number.isInteger(Number(v.palletCapacity)) ||
      Number(v.palletCapacity) <= 0
    )) {
      Alert.alert(
        'Eksik veya geçersiz araç ölçüsü',
        'Uzunluk, genişlik, iç yükseklik ve Euro palet kapasitesi geçerli şekilde girilmelidir.'
      );
      return;
    }

    if (vehicles.some(v => Number(v.capacity) > 3.5 && !v.trailerPlate.trim())) {
      Alert.alert(t.trailerRequiredTitle, t.trailerRequiredMessage);
      return;
    }

    const applicationDraft = {
      companyName: companyName.trim(),
      contactName: contactName.trim(),
      contactEmail: email.trim().toLowerCase(),
      contactPhone: phone.trim(),
      vehicles: vehicles.map(v => ({
        plate: v.plate.trim().toUpperCase(),
        capacity: Number(v.capacity),
        length_mm: Math.round(Number(v.length.replace(',', '.')) * 1000),
        width_mm: Math.round(Number(v.width.replace(',', '.')) * 1000),
        height_mm: Math.round(Number(v.height.replace(',', '.')) * 1000),
        pallet_capacity: Number(v.palletCapacity),
        trailerPlate: v.trailerPlate.trim().toUpperCase(),
        registrationSerial: v.registrationSerial.trim(),
        make: v.make.trim(),
        model: v.model.trim(),
        year: v.year.trim() ? Number(v.year) : null,
      })),
    };

    setLoading(true);

    try {
      let { data: { user } } = await supabase.auth.getUser();
      if (user && user.email?.toLowerCase() !== email.trim().toLowerCase()) {
  Alert.alert(
    t.emailMismatchTitle,
    t.emailMismatchMessage
  );
  return;
}

      if (!user) {
        if (password.length < 8) {
          Alert.alert(t.passwordRequiredTitle, t.passwordEightRequired);
          return;
        }

        await savePendingCarrierApplication(applicationDraft);

        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: { full_name: contactName.trim() },
          },
        });

        if (error) throw error;
        user = data.user;

        if (!user) {
          Alert.alert(t.registrationIncomplete, t.userCreationFailed);
          return;
        }

        if (!data.session) {
          Alert.alert(
            t.emailVerificationRequired,
            t.carrierEmailVerification
          );
          router.replace('/' as never);
          return;
        }
      }

      const { error: applicationError } = await supabase.rpc('submit_carrier_application', {
        p_company_name: applicationDraft.companyName,
        p_contact_name: applicationDraft.contactName,
        p_contact_email: applicationDraft.contactEmail,
        p_contact_phone: applicationDraft.contactPhone,
        p_vehicles_data: applicationDraft.vehicles,
      });

      if (applicationError) throw applicationError;

      await clearPendingCarrierApplication();

      await supabase.auth.signOut();

      Alert.alert(
        t.applicationReceived,
        t.applicationReceivedMessage,
        [{ text: t.ok, onPress: () => router.replace('/' as never) }]
      );
    } catch (error) {
      Alert.alert(
        t.operationFailed,
        error instanceof Error ? error.message : t.unexpectedError
      );
    } finally {
      setLoading(false);
    }
  };

  const field = (
    label: string,
    value: string,
    onChangeText: (value: string) => void,
    placeholder: string,
    options: { keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'numeric'; secureTextEntry?: boolean } = {}
  ) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8A94A6"
        autoCapitalize="none"
        keyboardType={options.keyboardType ?? 'default'}
        secureTextEntry={options.secureTextEntry}
      />
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={styles.safe}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => router.replace('/' as never)}>
          <Text style={styles.back}>{t.backToLogin}</Text>
        </TouchableOpacity>

        <Text style={styles.brand}>LUNARIS GROUP</Text>
        <Text style={styles.heading}>{t.carrierRegisterTitle}</Text>
        <Text style={styles.subtitle}>{t.carrierRegisterSubtitle}</Text>

        <View style={styles.card}>
          <Text style={styles.section}>{t.companyInformation}</Text>
          {field(t.companyTitle, companyName, setCompanyName, t.companyNamePlaceholder)}
          {field(t.contactPerson, contactName, setContactName, t.fullNamePlaceholder)}
          {field(t.emailAddress, email, setEmail, t.companyEmailPlaceholder, { keyboardType: 'email-address' })}
          {field(t.phoneNumber, phone, setPhone, t.phonePlaceholder, { keyboardType: 'phone-pad' })}
          {field(t.accountPassword, password, setPassword, t.passwordEightChars, { secureTextEntry: true })}
          <Text style={styles.hint}>{t.existingAccountHint}</Text>
        </View>

        {vehicles.map((vehicle, index) => (
          <View style={styles.card} key={index}>
            <View style={styles.vehicleHeader}>
              <Text style={styles.section}>{t.vehicleNumber} {index + 1}</Text>
              {vehicles.length > 1 && (
                <TouchableOpacity onPress={() => removeVehicle(index)}>
                  <Text style={styles.remove}>{t.removeVehicle}</Text>
                </TouchableOpacity>
              )}
            </View>
            {field(t.vehiclePlate, vehicle.plate, v => updateVehicle(index, 'plate', v), '16 ABC 123')}
            {field(t.capacityTon, vehicle.capacity, v => updateVehicle(index, 'capacity', v), t.capacityExample, { keyboardType: 'numeric' })}
            {field(t.trailerRequiredLabel, vehicle.trailerPlate, v => updateVehicle(index, 'trailerPlate', v), t.trailerPlatePlaceholder)}
            {field(t.registrationSerial, vehicle.registrationSerial, v => updateVehicle(index, 'registrationSerial', v), t.serialPlaceholder)}
            {field(t.brandLabel, vehicle.make, v => updateVehicle(index, 'make', v), t.vehicleBrandPlaceholder)}
            {field(t.modelLabel, vehicle.model, v => updateVehicle(index, 'model', v), t.vehicleModelPlaceholder)}
            {field(t.modelYear, vehicle.year, v => updateVehicle(index, 'year', v), t.yearExample, { keyboardType: 'numeric' })}
            {field('Kasa uzunluğu (m)', vehicle.length, v => updateVehicle(index, 'length', v), '13.60', { keyboardType: 'numeric' })}
            {field('Kasa genişliği (m)', vehicle.width, v => updateVehicle(index, 'width', v), '2.45', { keyboardType: 'numeric' })}
            {field('İç yükseklik (m)', vehicle.height, v => updateVehicle(index, 'height', v), '2.70', { keyboardType: 'numeric' })}
            {field('Euro palet kapasitesi (adet)', vehicle.palletCapacity, v => updateVehicle(index, 'palletCapacity', v), '33', { keyboardType: 'numeric' })}
          </View>
        ))}

        {vehicles.length < 3 && (
          <TouchableOpacity style={styles.addButton} onPress={addVehicle}>
            <Text style={styles.addText}>{t.addVehicle} ({vehicles.length}/3)</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.submit, loading && styles.disabled]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitText}>{t.submitApplication}</Text>
          )}
        </TouchableOpacity>

        <Text style={styles.footer}>{t.applicationFooter}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F3F6FA' },
  container: { padding: 22, paddingTop: 35, paddingBottom: 45 },
  back: { color: '#526A87', fontWeight: '700', marginBottom: 25 },
  brand: { color: '#10243E', fontSize: 22, fontWeight: '900', textAlign: 'center' },
  heading: { color: '#14263F', fontSize: 23, fontWeight: '800', textAlign: 'center', marginTop: 20 },
  subtitle: { color: '#68768A', fontSize: 13, textAlign: 'center', marginTop: 8, marginBottom: 22 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginBottom: 16, elevation: 2 },
  section: { color: '#142B49', fontSize: 14, fontWeight: '900', letterSpacing: 0.6 },
  field: { marginTop: 15 },
  label: { color: '#263A53', fontSize: 12, fontWeight: '700', marginBottom: 7 },
  input: { height: 48, borderWidth: 1, borderColor: '#DCE3EC', borderRadius: 10, paddingHorizontal: 12, color: '#14263F', backgroundColor: '#FBFCFE' },
  hint: { color: '#68768A', fontSize: 11, lineHeight: 17, marginTop: 12 },
  vehicleHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  remove: { color: '#B54747', fontSize: 12, fontWeight: '700' },
  addButton: { borderWidth: 1.5, borderColor: '#C18B2C', borderRadius: 11, padding: 15, alignItems: 'center', marginBottom: 16 },
  addText: { color: '#8B641E', fontWeight: '800', fontSize: 13 },
  submit: { backgroundColor: '#142B49', borderRadius: 11, minHeight: 54, justifyContent: 'center', alignItems: 'center' },
  disabled: { opacity: 0.6 },
  submitText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 0.6 },
  footer: { color: '#68768A', textAlign: 'center', fontSize: 11, marginTop: 18 },
});
