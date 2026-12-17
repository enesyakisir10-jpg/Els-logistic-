import { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { supabase } from '../lib/supabase';

type Vehicle = {
  plate: string;
  capacity: string;
  trailerPlate: string;
  registrationSerial: string;
  make: string;
  model: string;
  year: string;
};

const emptyVehicle = (): Vehicle => ({
  plate: '',
  capacity: '',
  trailerPlate: '',
  registrationSerial: '',
  make: '',
  model: '',
  year: '',
});

export default function CarrierRegisterScreen() {
  const router = useRouter();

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
      Alert.alert('Eksik bilgi', 'Firma ve iletişim bilgilerini doldurun.');
      return;
    }

    if (vehicles.some(v => !v.plate.trim() || !v.capacity.trim())) {
      Alert.alert('Eksik araç bilgisi', 'Her araç için plaka ve tonaj girilmelidir.');
      return;
    }

    if (vehicles.some(v => !Number.isFinite(Number(v.capacity)) || Number(v.capacity) <= 0)) {
      Alert.alert('Geçersiz tonaj', 'Araç tonajını geçerli bir sayı olarak girin.');
      return;
    }

    if (vehicles.some(v => Number(v.capacity) > 3.5 && !v.trailerPlate.trim())) {
      Alert.alert('Dorse plakası gerekli', '3,5 ton üzerindeki araçlar için dorse plakası girilmelidir.');
      return;
    }

    setLoading(true);

    try {
      let { data: { user } } = await supabase.auth.getUser();
      if (user && user.email?.toLowerCase() !== email.trim().toLowerCase()) {
  Alert.alert(
    'E-posta uyuşmazlığı',
    'Başvuru e-posta adresi, giriş yaptığınız hesabın e-posta adresiyle aynı olmalıdır.'
  );
  return;
}

      if (!user) {
        if (password.length < 8) {
          Alert.alert('Şifre gerekli', 'Yeni hesap için en az 8 karakterli bir şifre belirleyin.');
          return;
        }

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
          Alert.alert('Kayıt tamamlanamadı', 'Kullanıcı hesabı oluşturulamadı.');
          return;
        }

        if (!data.session) {
          Alert.alert(
            'E-posta doğrulaması gerekli',
            'Hesabınız oluşturuldu. E-postanıza gelen doğrulama bağlantısını açın. Ardından giriş yaparak firma başvurunuzu tamamlayabilirsiniz.'
          );
          router.replace('/' as never);
          return;
        }
      }

      const { error: applicationError } = await supabase.rpc('submit_carrier_application', {
        p_company_name: companyName.trim(),
        p_contact_name: contactName.trim(),
        p_contact_email: email.trim().toLowerCase(),
        p_contact_phone: phone.trim(),
        p_vehicles_data: vehicles.map(v => ({
          plate: v.plate.trim().toUpperCase(),
          capacity: Number(v.capacity),
          trailerPlate: v.trailerPlate.trim().toUpperCase(),
          registrationSerial: v.registrationSerial.trim(),
          make: v.make.trim(),
          model: v.model.trim(),
          year: v.year.trim() ? Number(v.year) : null,
        })),
      });

      if (applicationError) throw applicationError;

      await supabase.auth.signOut();

      Alert.alert(
        'Başvuru alındı',
        'Taşıyıcı firma başvurunuz başarıyla gönderildi. Yönetici incelemesinden sonra bilgilendirileceksiniz.',
        [{ text: 'Tamam', onPress: () => router.replace('/' as never) }]
      );
    } catch (error) {
      Alert.alert(
        'İşlem başarısız',
        error instanceof Error ? error.message : 'Beklenmeyen bir hata oluştu.'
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
          <Text style={styles.back}>‹ GİRİŞ EKRANINA DÖN</Text>
        </TouchableOpacity>

        <Text style={styles.brand}>LUNARIS GROUP</Text>
        <Text style={styles.heading}>Taşıyıcı Firma Başvurusu</Text>
        <Text style={styles.subtitle}>Firma ve araç bilgilerinizi eksiksiz doldurun.</Text>

        <View style={styles.card}>
          <Text style={styles.section}>FİRMA BİLGİLERİ</Text>
          {field('Firma unvanı', companyName, setCompanyName, 'Firma adı')}
          {field('Yetkili kişinin adı soyadı', contactName, setContactName, 'Ad soyad')}
          {field('E-posta adresi', email, setEmail, 'ornek@firma.com', { keyboardType: 'email-address' })}
          {field('Telefon numarası', phone, setPhone, '+90 5XX XXX XX XX', { keyboardType: 'phone-pad' })}
          {field('Hesap şifresi', password, setPassword, 'En az 8 karakter', { secureTextEntry: true })}
          <Text style={styles.hint}>Daha önce hesap oluşturduysanız giriş yaptıktan sonra bu formu doldurabilirsiniz.</Text>
        </View>

        {vehicles.map((vehicle, index) => (
          <View style={styles.card} key={index}>
            <View style={styles.vehicleHeader}>
              <Text style={styles.section}>ARAÇ {index + 1}</Text>
              {vehicles.length > 1 && (
                <TouchableOpacity onPress={() => removeVehicle(index)}>
                  <Text style={styles.remove}>Aracı kaldır</Text>
                </TouchableOpacity>
              )}
            </View>
            {field('Araç plakası', vehicle.plate, v => updateVehicle(index, 'plate', v), '16 ABC 123')}
            {field('Taşıma kapasitesi (ton)', vehicle.capacity, v => updateVehicle(index, 'capacity', v), 'Örn. 3.5', { keyboardType: 'numeric' })}
            {field('Dorse plakası (3,5 ton üzeri araçlarda zorunlu)', vehicle.trailerPlate, v => updateVehicle(index, 'trailerPlate', v), 'Dorse plakası')}
            {field('Ruhsat seri numarası', vehicle.registrationSerial, v => updateVehicle(index, 'registrationSerial', v), 'Seri numarası')}
            {field('Marka', vehicle.make, v => updateVehicle(index, 'make', v), 'Araç markası')}
            {field('Model', vehicle.model, v => updateVehicle(index, 'model', v), 'Araç modeli')}
            {field('Model yılı', vehicle.year, v => updateVehicle(index, 'year', v), 'Örn. 2022', { keyboardType: 'numeric' })}
          </View>
        ))}

        {vehicles.length < 3 && (
          <TouchableOpacity style={styles.addButton} onPress={addVehicle}>
            <Text style={styles.addText}>+ ARAÇ EKLE ({vehicles.length}/3)</Text>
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
            <Text style={styles.submitText}>BAŞVURUYU GÖNDER</Text>
          )}
        </TouchableOpacity>

        <Text style={styles.footer}>Başvurunuz yönetici onayına sunulacaktır.</Text>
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
