import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/supabase';
import { useTranslations } from '../i18n/translations';
import { useLanguage } from '../i18n/LanguageContext';

export default function DriverRegisterScreen() {
  const router = useRouter();
  const { language } = useLanguage();
  const t = useTranslations(language);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [verificationPending, setVerificationPending] = useState(false);

  async function acceptInvitation() {
    const { data, error } = await supabase.rpc(
      'accept_driver_invitation',
      { p_token: token }
    );

    if (error) {
      throw error;
    }

    if (!data || data.length === 0) {
      throw new Error(
        t.invalidInvitation
      );
    }

    Alert.alert(
      t.registrationSuccess,
      t.driverActivated,
      [{ text: t.loginButton, onPress: () => router.replace('/') }]
    );
  }

  async function handleRegistration() {
    if (!email.trim() || !password || !token.trim()) {
      Alert.alert(t.missingInformation, t.enterRegistrationFields);
      return;
    }

    if (!/^\d{6}$/.test(token)) {
      Alert.alert(t.invalidInvitationTitle, t.invitationSixDigits);
      return;
    }

    if (!email.includes('@')) {
      Alert.alert(t.invalidEmailTitle, t.enterValidEmail);
      return;
    }

    if (password.length < 6) {
      Alert.alert(t.shortPasswordTitle, t.passwordMinLength);
      return;
    }

    setLoading(true);

    try {
      if (!verificationPending) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: { full_name: 'Sürücü' },
          },
        });

        if (error) throw error;

        if (!data.session) {
          setVerificationPending(true);
          Alert.alert(
            t.emailVerificationRequired,
            t.verifyEmailInstructions
          );
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

        if (error) throw error;
      }

      await acceptInvitation();
    } catch (error) {
      Alert.alert(
        t.registrationFailed,
        error instanceof Error ? error.message : t.genericError
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.safe}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.logoBox}>
          <Text style={styles.logo}>LUNARIS</Text>
          <Text style={styles.logoSub}>GROUP LOGISTICS</Text>
        </View>

        <Text style={styles.title}>{t.driverRegisterTitle}</Text>
        <Text style={styles.description}>
          {t.driverRegisterDescription}
        </Text>

        <View style={styles.card}>
          <Text style={styles.label}>{t.invitedEmail}</Text>
          <TextInput
            style={styles.input}
            placeholder="example@email.com"
            placeholderTextColor="#8994A3"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <Text style={styles.label}>{t.passwordLabel}</Text>
          <TextInput
            style={styles.input}
            placeholder={t.passwordPlaceholder}
            placeholderTextColor="#8994A3"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />

          <Text style={styles.label}>{t.invitationCode}</Text>
          <TextInput
            style={styles.input}
            placeholder={t.invitationPlaceholder}
            placeholderTextColor="#8994A3"
            value={token}
            onChangeText={(value) => setToken(value.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
          />

          <TouchableOpacity
            style={[styles.button, loading && styles.disabled]}
            onPress={handleRegistration}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>
                {verificationPending
                  ? t.verifyContinue
                  : t.completeDriverRegistration}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.replace('/')}
          >
            <Text style={styles.backText}>{t.backToLogin}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F3F6FA' },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  logoBox: {
    alignSelf: 'center',
    backgroundColor: '#10243E',
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    marginBottom: 28,
  },
  logo: { color: '#FFFFFF', fontSize: 25, fontWeight: '900' },
  logoSub: {
    color: '#D9A441',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 5,
  },
  title: {
    color: '#10243E',
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  description: {
    color: '#68768A',
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 22,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
  },
  label: {
    color: '#263A53',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
    marginTop: 10,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: '#DCE3EC',
    borderRadius: 9,
    paddingHorizontal: 13,
    color: '#10243E',
    backgroundColor: '#FBFCFE',
  },
  button: {
    height: 52,
    backgroundColor: '#10243E',
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 12,
  },
  disabled: { opacity: 0.5 },
  backButton: { alignItems: 'center', padding: 16 },
  backText: { color: '#8B641E', fontWeight: '800', fontSize: 12 },
});
