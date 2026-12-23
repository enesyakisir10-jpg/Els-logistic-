import { useState } from 'react';
import { LANGUAGES, useLanguage } from '../i18n/LanguageContext';
import { useTranslations } from '../i18n/translations';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/supabase';
import { getUserProfile } from '../auth/getProfile';
import {
  getPendingCarrierApplication,
  clearPendingCarrierApplication,
} from '../lib/carrierApplicationDraft';
import {Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function LoginScreen() {
  const { language, setLanguage } = useLanguage();
  const t = useTranslations(language);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const router = useRouter();


  const handleForgotPassword = async () => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      Alert.alert(t.passwordReset, t.resetEmailRequired);
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        normalizedEmail,
        { redirectTo: 'androidapp://reset-password' }
      );

      if (error) throw error;

      Alert.alert(t.passwordReset, t.resetEmailSent);
    } catch {
      Alert.alert(t.passwordReset, t.resetEmailFailed);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert(t.missingInfo, t.enterCredentials);
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        Alert.alert(t.loginFailed, t.invalidCredentials);
        return;
      }

      const pendingApplication = await getPendingCarrierApplication();

      if (
        pendingApplication &&
        pendingApplication.contactEmail.toLowerCase() === email.trim().toLowerCase()
      ) {
        const { error: applicationError } = await supabase.rpc(
          'submit_carrier_application',
          {
            p_company_name: pendingApplication.companyName,
            p_contact_name: pendingApplication.contactName,
            p_contact_email: pendingApplication.contactEmail,
            p_contact_phone: pendingApplication.contactPhone,
            p_vehicles_data: pendingApplication.vehicles,
          }
        );

        if (applicationError) {
          const { data: existingApplication, error: lookupError } = await supabase
            .from('carrier_applications')
            .select('id, application_status')
            .eq('applicant_profile_id', data.user.id)
            .in('application_status', ['pending', 'approved'])
            .maybeSingle();

          if (lookupError) throw lookupError;

          if (existingApplication) {
            await clearPendingCarrierApplication();
            await supabase.auth.signOut();
            Alert.alert(
              t.alreadyApplied,
              existingApplication.application_status === 'approved'
                ? t.alreadyApproved
                : t.pendingReview
            );
            return;
          }

          Alert.alert(
            t.applicationFailed,
            t.applicationFailed
          );
          return;
        }

        await clearPendingCarrierApplication();
        await supabase.auth.signOut();

        Alert.alert(
          t.applicationReceived,
          t.applicationSuccess
        );
        return;
      }

      const { data: account, error: accountError } = await supabase
        .from('profiles')
        .select('role, active')
        .eq('id', data.user.id)
        .maybeSingle();

      if (accountError) throw accountError;
      if (!account) throw new Error(t.profileMissing);

      if (account.role === 'carrier' && account.active !== true) {
        router.replace('/carrier-register' as never);
        return;
      }

      const profile = await getUserProfile(data.user.id);
      router.replace(`/${profile.role}` as never);

    } catch (error) {
      await supabase.auth.signOut();
      Alert.alert(
        t.loginProcessFailed,
        t.tryAgain
      );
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
          <View style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 22 }}>
            {LANGUAGES.map(item => (
              <TouchableOpacity
                key={item.code}
                onPress={() => setLanguage(item.code)}
                style={{
                  paddingHorizontal: 11,
                  paddingVertical: 9,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: language === item.code ? '#C18B2C' : '#DCE3EC',
                  backgroundColor: language === item.code ? '#FFF7E8' : '#FFFFFF',
                }}
              >
                <Text style={{ color: '#14263F', fontSize: 12, fontWeight: language === item.code ? '800' : '600' }}>
                  {item.flag} {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.logoBox}>
            <Image
              source={require('../../assets/images/lunaris-logo.png')}
              style={styles.logoImage}
              resizeMode="contain"
              accessibilityLabel="Lunaris Group Logistics"
            />
          </View>

          <Text style={styles.heading}>{t.welcome}</Text>
          <Text style={styles.subtitle}>
            {t.loginDescription}
          </Text>

          <View style={styles.card}>
            <Text style={styles.label}>{t.email}</Text>
            <TextInput
              style={styles.input}
              placeholder="example@company.com"
              placeholderTextColor="#8A94A6"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <Text style={styles.label}>{t.password}</Text>
            <TextInput
              style={styles.input}
              placeholder={t.enterPassword}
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
              <Text style={styles.loginText}>{loading ? t.loggingIn : t.login}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.forgotButton}
              onPress={handleForgotPassword}
              disabled={loading}
            >
              <Text style={styles.forgotText}>
                {loading ? t.sendingResetEmail : t.forgotPassword}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.registerBox}>
            <Text style={styles.registerTitle}>{t.noCarrier}</Text>
            <Text style={styles.registerDescription}>
              {t.carrierDescription}
            </Text>
            <TouchableOpacity
              style={styles.registerButton}
              onPress={() => router.push('/carrier-register' as never)}
            >
              <Text style={styles.registerText}>{t.carrierApplication}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.registerBox}>
            <Text style={styles.registerTitle}>{t.invited}</Text>
            <Text style={styles.registerDescription}>
              {t.driverDescription}
            </Text>
            <TouchableOpacity
              style={styles.registerButton}
              onPress={() => router.push('/driver-register' as never)}
            >
              <Text style={styles.registerText}>{t.driverRegister}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.footer}>{t.footer}</Text>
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
    justifyContent: 'center',
    width: 210,
    height: 150,
    marginBottom: 20,
  },
  logoImage: {
    width: 190,
    height: 140,
  },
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
