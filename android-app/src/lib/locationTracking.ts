import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import { supabase } from './supabase';

export const LOCATION_TASK_NAME = 'lunaris-background-location';

TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  if (error || !data) return;

  const locations = (data as { locations?: Location.LocationObject[] }).locations ?? [];

  for (const location of locations) {
    const { latitude, longitude, accuracy, speed, heading } = location.coords;

    const { error: saveError } = await supabase.rpc(
      'record_my_vehicle_location',
      {
        p_latitude: latitude,
        p_longitude: longitude,
        p_accuracy_m: accuracy,
        p_speed_mps: speed,
        p_heading_deg: heading,
        p_recorded_at: new Date(location.timestamp).toISOString(),
      }
    );

    if (saveError) {
      console.warn('GPS konumu kaydedilemedi:', saveError.message);
    }
  }
});
