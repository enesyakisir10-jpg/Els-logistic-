import { useEffect, useState } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { getUserProfile } from '../auth/getProfile';
import {
  registerPushNotifications,
  unregisterPushNotifications,
} from '../lib/pushNotifications';
import '../lib/locationTracking';
import { LanguageProvider } from '../i18n/LanguageContext';

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    let pushRegistrationStarted = false;

    const registerPushOnce = () => {
      if (pushRegistrationStarted) return;
      pushRegistrationStarted = true;
      void registerPushNotifications();
    };

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === 'SIGNED_IN' && session?.user) {
          registerPushOnce();
        }
      }
    );

    const checkSession = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();

        if (!active) return;

        if (
          segments[0] === 'carrier-register' ||
          segments[0] === 'driver-register' ||
          segments[0] === 'reset-password'
        ) {
          return;
        }

        if (user === null) {
          if (segments.length > 0) {
            router.replace('/' as never);
          }
          return;
        }

        const profile = await getUserProfile(user.id);

        if (!active) return;

        if (profile.role === "carrier" || profile.role === "driver") {
          void registerPushNotifications();
        }

        const target = `/${profile.role}`;

        if (segments[0] !== profile.role) {
          router.replace(target as never);
        }
      } catch {
        await unregisterPushNotifications();
        await supabase.auth.signOut();
        if (active) router.replace('/' as never);
      } finally {
        if (active) setChecking(false);
      }
    };

    checkSession();

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  if (checking) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F3F6FA' }}>
        <ActivityIndicator size="large" color="#D9A441" />
      </View>
    );
  }

  return (
    <LanguageProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </LanguageProvider>
  );
}
