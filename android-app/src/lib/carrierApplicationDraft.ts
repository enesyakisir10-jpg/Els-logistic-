import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@lunaris/pending-carrier-application';

export type PendingCarrierApplication = {
  companyName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  vehicles: {
    plate: string;
    capacity: number;
    trailerPlate: string;
    registrationSerial: string;
    make: string;
    model: string;
    year: number | null;
    length_mm: number;
    width_mm: number;
    height_mm: number;
    pallet_capacity: number;
  }[];
};

export async function savePendingCarrierApplication(
  application: PendingCarrierApplication
) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(application));
}

export async function getPendingCarrierApplication(): Promise<PendingCarrierApplication | null> {
  const value = await AsyncStorage.getItem(STORAGE_KEY);
  if (!value) return null;

  try {
    return JSON.parse(value) as PendingCarrierApplication;
  } catch {
    await AsyncStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export async function clearPendingCarrierApplication() {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
