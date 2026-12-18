import { useState } from 'react';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/supabase';
import { getUserProfile } from '../auth/getProfile';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const router = useRouter();

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Eksik bilgi', 'E-posta ve şifrenizi girin.');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        Alert.alert('Giriş başarısız', 'E-posta veya şifre hatalı. Bilgilerinizi kontrol edin.');
        return;
      }
      try {
  const { data: account, error: accountError } = await supabase
    .from('profiles')
    .select('role, active')
    .eq('id', data.user.id)
    .maybeSingle();

  if (accountError) throw accountError;
  if (!account) throw new Error('Kullanıcı profili bulunamadı.');

  if (account.role === 'carrier' && account.active !== true) {
    router.replace('/carrier-register' as never);
    return;
  }

  const profile = await getUserProfile(data.user.id);
  router.replace(`/${profile.role}` as never);
} catch (profileError) {
  await supabase.auth.signOut();
  Alert.alert(
    'Hesap doğrulanamadı',
    profileError instanceof Error ? profileError.message : 'Profil bilgileri alınamadı.'
  );
}

    } catch {
      Alert.alert('Bağlantı hatası', 'Giriş sırasında bir sorun oluştu. Tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.logoBox}>
            <Text style={styles.logo}>LUNARIS GROUP</Text>
            <Text style={styles.logoSub}>LOGISTICS</Text>
          </View>

          <Text style={styles.heading}>Hoş Geldiniz</Text>
          <Text style={styles.subtitle}>
            Lunaris Group Logistics taşıyıcı firma yönetim sistemine giriş yapın.
          </Text>

          <View style={styles.card}>
            <Text style={styles.label}>E-posta adresi</Text>
            <TextInput
              style={styles.input}
              placeholder="ornek@firma.com"
              placeholderTextColor="#8A94A6"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <Text style={styles.label}>Şifre</Text>
            <TextInput
              style={styles.input}
              placeholder="Şifrenizi girin"
              placeholderTextColor="#8A94A6"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />

            <TouchableOpacity
              style={styles.loginButton}
              onPress={handleLogin}
              disabled={loading}
            >
              <Text style={styles.loginText}>{loading ? 'GİRİŞ YAPILIYOR...' : 'GİRİŞ YAP'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.forgotButton}
              onPress={() =>
                Alert.alert('Şifre yenileme', 'Şifre yenileme özelliği hazırlanacak.')
              }
            >
              <Text style={styles.forgotText}>Şifremi Unuttum</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.registerBox}>
            <Text style={styles.registerTitle}>Henüz taşıyıcı firmanız yok mu?</Text>
            <Text style={styles.registerDescription}>
              Lunaris Group Logistics ağına katılmak için firma başvurusu oluşturun.
            </Text>
            <TouchableOpacity
              style={styles.registerButton}
              onPress={() => router.push('/carrier-register' as never)}
            >
              <Text style={styles.registerText}>TAŞIYICI FİRMA BAŞVURUSU</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.registerBox}>
            <Text style={styles.registerTitle}>Bir taşıyıcı firma tarafından davet mi edildiniz?</Text>
            <Text style={styles.registerDescription}>
              Davet kodunuzla sürücü hesabınızı oluşturun.
            </Text>
            <TouchableOpacity
              style={styles.registerButton}
              onPress={() => router.push('/driver-register' as never)}
            >
              <Text style={styles.registerText}>SÜRÜCÜ DAVETİYLE KAYIT OL</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.footer}>LUNARIS GROUP LOGISTICS • GÜVENİLİR TAŞIMACILIK</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: '#F3F6FA' },
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 35,
    paddingBottom: 28,
    justifyContent: 'center',
  },
  logoBox: {
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: '#10243E',
    width: 112,
    height: 112,
    borderRadius: 24,
    justifyContent: 'center',
    marginBottom: 30,
  },
  logo: { color: '#FFFFFF', fontSize: 38, fontWeight: '900', letterSpacing: 2 },
  logoSub: { color: '#D9A441', fontSize: 11, fontWeight: '800', letterSpacing: 3 },
  heading: {
    color: '#14263F',
    fontSize: 29,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    color: '#68768A',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 9,
    marginBottom: 28,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
    shadowColor: '#14263F',
    shadowOpacity: 0.07,
    shadowRadius: 18,
    elevation: 3,
  },
  label: {
    color: '#263A53',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 9,
    marginTop: 8,
  },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: '#DCE3EC',
    borderRadius: 11,
    paddingHorizontal: 14,
    color: '#14263F',
    fontSize: 15,
    backgroundColor: '#FBFCFE',
    marginBottom: 13,
  },
  loginButton: {
    height: 54,
    backgroundColor: '#142B49',
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  loginText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14, letterSpacing: 1 },
  forgotButton: { alignSelf: 'center', padding: 14 },
  forgotText: { color: '#526A87', fontSize: 13, fontWeight: '600' },
  registerBox: {
    marginTop: 22,
    padding: 20,
    borderRadius: 18,
    backgroundColor: '#E7EDF5',
    alignItems: 'center',
  },
  registerTitle: { color: '#14263F', fontSize: 15, fontWeight: '800' },
  registerDescription: {
    color: '#68768A',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 7,
    marginBottom: 15,
  },
  registerButton: {
    width: '100%',
    minHeight: 49,
    borderWidth: 1.5,
    borderColor: '#C18B2C',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  registerText: { color: '#8B641E', fontWeight: '800', fontSize: 12, letterSpacing: 0.4 },
  footer: {
    color: '#9AA5B4',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    textAlign: 'center',
    marginTop: 30,
  },
});
