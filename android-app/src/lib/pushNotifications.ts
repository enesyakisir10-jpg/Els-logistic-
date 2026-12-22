import { Alert, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { supabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function getProjectId(): string | undefined {
  return (
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId
  );
}

export async function registerPushNotifications(): Promise<string | null> {
  let stage = 'Cihaz kontrolü';
  try {
    if (!Device.isDevice) {
      console.log('Push notifications require a physical device.');
      return null;
    }

    stage = 'Android bildirim kanalı';
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Lunaris bildirimleri',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#208AEF',
      });
    }

    stage = 'Bildirim izni kontrolü';
    const current = await Notifications.getPermissionsAsync();
    let status = current.status;

    if (status !== 'granted') {
      stage = 'Bildirim izni isteme';
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }

    if (status !== 'granted') {
      console.log('Notification permission not granted.');
      return null;
    }

    stage = 'Expo proje kimliği kontrolü';
    const projectId = getProjectId();
    if (!projectId) {
      throw new Error('Expo project ID is missing.');
    }

    stage = 'Expo bildirim tokenı alma';
    const tokenResult = await Notifications.getExpoPushTokenAsync({
      projectId,
    });

    const token = tokenResult.data;
    stage = 'Supabase token kaydı';
    const { error } = await supabase.rpc('register_my_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });

    if (error) throw error;

    return token;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error('Lunaris push registration failed:', stage, detail);
    Alert.alert('Bildirim kaydı başarısız', `Aşama: ${stage}\nHata: ${detail}`);
    return null;
  }
}

export async function unregisterPushNotifications(): Promise<void> {
  try {
    const projectId = getProjectId();
    const tokenResult = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    const { error } = await supabase.rpc('unregister_my_push_token', {
      p_token: tokenResult.data,
    });

    if (error) {
      console.warn('Push token deactivation failed:', error);
    }
  } catch (error) {
    console.warn('Push token lookup failed during logout:', error);
  }
}
