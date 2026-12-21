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

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();

        if (!active) return;

        if (segments[0] === 'carrier-register' || segments[0] === 'driver-register') {
          if (user) {
            void registerPushNotifications();
          }
          return;
        }

        if (user === null) {
          void unregisterPushNotifications();
          if (segments.length > 0) {
            router.replace('/' as never);
          }
          return;
        }

        void registerPushNotifications();

        const profile = await getUserProfile(user.id);

        if (!active) return;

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
    };
  }, []);

  if (checking) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F3F6FA' }}>
        <ActivityIndicator size="large" color="#D9A441" />
      </View>
    );
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
