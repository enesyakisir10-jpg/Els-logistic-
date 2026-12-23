import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '../i18n/LanguageContext';
import { useTranslations } from '../i18n/translations';
import { supabase } from '../lib/supabase';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { language } = useLanguage();
  const t = useTranslations(language);

  const [checking, setChecking] = useState(true);
  const [validLink, setValidLink] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    let handled = false;

    const processUrl = async (url: string | null) => {
      if (!url || handled) return;

      try {
        const parsed = new URL(url);
        const params = new URLSearchParams(parsed.search);
        const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));

        const code = params.get('code');
        const accessToken = hash.get('access_token');
        const refreshToken = hash.get('refresh_token');
        const type = params.get('type') || hash.get('type');

        if (!code && !(accessToken && refreshToken)) {
          if (active) setValidLink(false);
          return;
        }
        handled = true;

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
        }

        if (active) setValidLink(type === 'recovery' || !!code || !!accessToken);
      } catch {
        if (active) setValidLink(false);
      } finally {
        if (active) setChecking(false);
      }
    };

    const subscription = Linking.addEventListener('url', ({ url }) => {
      void processUrl(url);
    });

    void Linking.getInitialURL().then(url => {
      if (url) {
        void processUrl(url);
      } else {
        void supabase.auth.getSession().then(({ data }) => {
          if (active) {
            setValidLink(false);
            setChecking(false);
          }
        });
      }
    }).catch(() => {
      if (active) setChecking(false);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const handleSavePassword = async () => {
    if (password.length < 8) {
      Alert.alert(t.passwordReset, t.passwordTooShort);
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert(t.passwordReset, t.passwordMismatch);
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;

      Alert.alert(t.passwordReset, t.passwordUpdated, [
        {
          text: t.ok,
          onPress: async () => {
            await supabase.auth.signOut();
            router.replace('/' as never);
          },
        },
      ]);
    } catch {
      Alert.alert(t.passwordReset, t.passwordUpdateFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.container}>
          <View style={styles.card}>
            <Text style={styles.heading}>{t.passwordReset}</Text>

            {checking ? (
              <ActivityIndicator size="large" color="#D9A441" />
            ) : !validLink ? (
              <>
                <Text style={styles.description}>{t.invalidResetLink}</Text>
                <TouchableOpacity
                  style={styles.button}
                  onPress={() => router.replace('/' as never)}
                >
                  <Text style={styles.buttonText}>{t.backToLogin}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.label}>{t.newPassword}</Text>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  placeholder={t.newPassword}
                />

                <Text style={styles.label}>{t.confirmPassword}</Text>
                <TextInput
                  style={styles.input}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  placeholder={t.confirmPassword}
                />

                <TouchableOpacity
                  style={[styles.button, saving && styles.disabled]}
                  onPress={handleSavePassword}
                  disabled={saving}
                >
                  <Text style={styles.buttonText}>
                    {saving ? t.savingPassword : t.saveNewPassword}
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: '#F3F6FA' },
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    shadowColor: '#14263F',
    shadowOpacity: 0.07,
    shadowRadius: 18,
    elevation: 3,
  },
  heading: {
    color: '#14263F',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 24,
  },
  description: {
    color: '#68768A',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 20,
  },
  label: {
    color: '#263A53',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 10,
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
    marginBottom: 12,
  },
  button: {
    minHeight: 54,
    backgroundColor: '#142B49',
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    marginTop: 16,
  },
  disabled: { opacity: 0.6 },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
    textAlign: 'center',
  },
});
