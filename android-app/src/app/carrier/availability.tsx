import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';
import { useLanguage } from '../../i18n/LanguageContext';

const translations = {
  tr: {
    title: 'BOŞ ARAÇ BİLDİRİMİ',
    subtitle: 'Müsait olacak aracınızı ve konumunu bildirin.',
    vehicle: 'Araç plakası',
    choose: 'Araç seçin',
    country: 'Ülke',
    city: 'Şehir',
    date: 'Tahmini müsaitlik tarihi (GG/AA/YYYY)',
    save: 'BİLDİRİMİ GÖNDER',
    back: 'GERİ DÖN',
    loading: 'Bilgiler yükleniyor...',
    noVehicles: 'Kayıtlı aktif aracınız bulunmuyor.',
    levelError: 'Bu özellik yalnızca Seviye 1 firmalar için kullanılabilir.',
    required: 'Lütfen tüm alanları doldurun.',
    invalidDate: 'Tarihi GG/AA/YYYY biçiminde girin.',
    success: 'Boş araç bildiriminiz kaydedildi.',
    error: 'Bildirim kaydedilemedi: ',
    selectVehicle: 'Araç seçimi',
  },
  en: {
    title: 'VEHICLE AVAILABILITY',
    subtitle: 'Report your vehicle and its expected availability location.',
    vehicle: 'Vehicle plate',
    choose: 'Select vehicle',
    country: 'Country',
    city: 'City',
    date: 'Estimated availability date (DD/MM/YYYY)',
    save: 'SUBMIT REPORT',
    back: 'GO BACK',
    loading: 'Loading information...',
    noVehicles: 'You have no registered active vehicles.',
    levelError: 'This feature is available only to Level 1 companies.',
    required: 'Please complete all fields.',
    invalidDate: 'Enter the date in DD/MM/YYYY format.',
    success: 'Your vehicle availability report has been saved.',
    error: 'Could not save report: ',
    selectVehicle: 'Select vehicle',
  },
  ro: {
    title: 'DISPONIBILITATE VEHICUL',
    subtitle: 'Raportați vehiculul și locul unde va fi disponibil.',
    vehicle: 'Număr de înmatriculare',
    choose: 'Selectați vehiculul',
    country: 'Țara',
    city: 'Orașul',
    date: 'Data estimată a disponibilității (ZZ/LL/AAAA)',
    save: 'TRIMITEȚI RAPORTUL',
    back: 'ÎNAPOI',
    loading: 'Se încarcă informațiile...',
    noVehicles: 'Nu aveți vehicule active înregistrate.',
    levelError: 'Funcția este disponibilă numai companiilor de nivel 1.',
    required: 'Completați toate câmpurile.',
    invalidDate: 'Introduceți data în format ZZ/LL/AAAA.',
    success: 'Raportul de disponibilitate a fost salvat.',
    error: 'Raportul nu a putut fi salvat: ',
    selectVehicle: 'Selectați vehiculul',
  },
  bg: {
    title: 'СВОБОДЕН АВТОМОБИЛ',
    subtitle: 'Посочете автомобила и мястото, където ще бъде свободен.',
    vehicle: 'Регистрационен номер',
    choose: 'Изберете автомобил',
    country: 'Държава',
    city: 'Град',
    date: 'Очаквана дата на наличност (ДД/ММ/ГГГГ)',
    save: 'ИЗПРАТИ',
    back: 'НАЗАД',
    loading: 'Зареждане...',
    noVehicles: 'Нямате регистрирани активни автомобили.',
    levelError: 'Функцията е достъпна само за фирми от ниво 1.',
    required: 'Попълнете всички полета.',
    invalidDate: 'Въведете дата във формат ДД/ММ/ГГГГ.',
    success: 'Съобщението за свободен автомобил е записано.',
    error: 'Записът не беше успешен: ',
    selectVehicle: 'Изберете автомобил',
  },
  pl: {
    title: 'DOSTĘPNOŚĆ POJAZDU',
    subtitle: 'Zgłoś pojazd i miejsce, w którym będzie dostępny.',
    vehicle: 'Numer rejestracyjny',
    choose: 'Wybierz pojazd',
    country: 'Kraj',
    city: 'Miasto',
    date: 'Przewidywana data dostępności (DD/MM/RRRR)',
    save: 'WYŚLIJ ZGŁOSZENIE',
    back: 'WRÓĆ',
    loading: 'Ładowanie danych...',
    noVehicles: 'Brak zarejestrowanych aktywnych pojazdów.',
    levelError: 'Ta funkcja jest dostępna tylko dla firm poziomu 1.',
    required: 'Wypełnij wszystkie pola.',
    invalidDate: 'Wpisz datę w formacie DD/MM/RRRR.',
    success: 'Zgłoszenie dostępności pojazdu zostało zapisane.',
    error: 'Nie udało się zapisać zgłoszenia: ',
    selectVehicle: 'Wybierz pojazd',
  },
};

type Vehicle = {
  id: string;
  plate_number: string;
};

export default function VehicleAvailabilityScreen() {
  const router = useRouter();
  const { language } = useLanguage();
  const t = translations[language] || translations.tr;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [companyId, setCompanyId] = useState('');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleId, setVehicleId] = useState('');
  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [availableDate, setAvailableDate] = useState('');

  useEffect(() => {
    let alive = true;

    async function loadData() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Oturum bulunamadı.');

        const profile = await getUserProfile(user.id);
        if (profile.role !== 'carrier' || !profile.company_id) {
          throw new Error('Firma hesabı bulunamadı.');
        }

        const { data: company, error: companyError } = await supabase
          .from('carrier_companies')
          .select('id, carrier_level, approval_status')
          .eq('id', profile.company_id)
          .single();

        if (companyError) throw companyError;

        if (
          company.carrier_level !== 1 ||
          company.approval_status !== 'approved'
        ) {
          if (alive) setAllowed(false);
          return;
        }

        const { data, error } = await supabase
          .from('vehicles')
          .select('id, plate_number')
          .eq('company_id', profile.company_id)
          .eq('active', true)
          .order('created_at', { ascending: false });

        if (error) throw error;
        if (!alive) return;

        const list = (data || []) as Vehicle[];
        setCompanyId(profile.company_id);
        setVehicles(list);
        if (list.length === 1) setVehicleId(list[0].id);
        setAllowed(true);
      } catch (error) {
        if (alive) {
          Alert.alert(
            'Lunaris',
            error instanceof Error ? error.message : 'Bir hata oluştu.'
          );
        }
      } finally {
        if (alive) setLoading(false);
      }
    }

    void loadData();
    return () => {
      alive = false;
    };
  }, []);

  function toDatabaseDate(value: string): string | null {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (!match) return null;

    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) return null;

    return `${match[3]}-${match[2]}-${match[1]}`;
  }

  async function submitReport() {
    if (!vehicleId || !country.trim() || !city.trim() || !availableDate.trim()) {
      Alert.alert('Lunaris', t.required);
      return;
    }

    const databaseDate = toDatabaseDate(availableDate.trim());
    if (!databaseDate) {
      Alert.alert('Lunaris', t.invalidDate);
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from('vehicle_availability_reports')
        .insert({
          company_id: companyId,
          vehicle_id: vehicleId,
          country: country.trim(),
          city: city.trim(),
          available_date: databaseDate,
        });

      if (error) throw error;

      Alert.alert('Lunaris', t.success);
      setCountry('');
      setCity('');
      setAvailableDate('');
      if (vehicles.length > 1) setVehicleId('');
    } catch (error) {
      Alert.alert(
        'Lunaris',
        t.error + (error instanceof Error ? error.message : 'Bilinmeyen hata')
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Text style={styles.backText}>‹ {t.back}</Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.title}>{t.title}</Text>
        <Text style={styles.subtitle}>{t.subtitle}</Text>

        {loading ? (
          <ActivityIndicator color="#D9A441" style={{ margin: 28 }} />
        ) : !allowed ? (
          <Text style={styles.notice}>{t.levelError}</Text>
        ) : vehicles.length === 0 ? (
          <Text style={styles.notice}>{t.noVehicles}</Text>
        ) : (
          <>
            <Text style={styles.label}>{t.vehicle}</Text>
            {vehicles.map(vehicle => (
              <Pressable
                key={vehicle.id}
                onPress={() => setVehicleId(vehicle.id)}
                style={[
                  styles.vehicle,
                  vehicleId === vehicle.id && styles.vehicleSelected,
                ]}
              >
                <Text style={styles.vehicleText}>
                  {vehicleId === vehicle.id ? '●  ' : '○  '}
                  {vehicle.plate_number}
                </Text>
              </Pressable>
            ))}

            <Text style={styles.label}>{t.country}</Text>
            <TextInput
              value={country}
              onChangeText={setCountry}
              placeholder={t.country}
              style={styles.input}
              placeholderTextColor="#8994A3"
            />

            <Text style={styles.label}>{t.city}</Text>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder={t.city}
              style={styles.input}
              placeholderTextColor="#8994A3"
            />

            <Text style={styles.label}>{t.date}</Text>
            <TextInput
              value={availableDate}
              onChangeText={setAvailableDate}
              placeholder="15/01/2027"
              style={styles.input}
              placeholderTextColor="#8994A3"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />

            <Pressable
              style={[styles.submit, saving && styles.disabled]}
              disabled={saving}
              onPress={() => void submitReport()}
            >
              {saving
                ? <ActivityIndicator color="#FFFFFF" />
                : <Text style={styles.submitText}>{t.save}</Text>}
            </Pressable>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F9' },
  content: { padding: 18, paddingBottom: 40 },
  back: { paddingVertical: 12 },
  backText: { color: '#172B4D', fontWeight: '800', fontSize: 15 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5EAF0',
    padding: 18,
  },
  title: { color: '#172B4D', fontSize: 21, fontWeight: '900' },
  subtitle: { color: '#64748B', fontSize: 13, marginTop: 7, marginBottom: 20 },
  label: { color: '#26364B', fontSize: 13, fontWeight: '800', marginTop: 14, marginBottom: 7 },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8DEE8',
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: '#172B4D',
    fontSize: 15,
  },
  vehicle: {
    borderWidth: 1,
    borderColor: '#D8DEE8',
    borderRadius: 9,
    padding: 13,
    marginBottom: 7,
  },
  vehicleSelected: { borderColor: '#D9A441', backgroundColor: '#FFF9EC' },
  vehicleText: { color: '#172B4D', fontWeight: '800' },
  submit: {
    backgroundColor: '#172B4D',
    borderRadius: 10,
    padding: 15,
    alignItems: 'center',
    marginTop: 24,
  },
  disabled: { opacity: 0.6 },
  submitText: { color: '#FFFFFF', fontWeight: '900' },
  notice: { color: '#64748B', paddingVertical: 20, lineHeight: 22 },
});
