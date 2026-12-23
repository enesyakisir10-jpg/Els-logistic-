import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { useLanguage } from '../i18n/LanguageContext';
import type { Language } from '../i18n/LanguageContext';

type Role = 'admin' | 'carrier' | 'driver';

type Step = {
  title: string;
  body: string;
};

const CONTENT: Record<Language, Record<Role, Step[]>> = {
  tr: {
    admin: [
      { title: 'Yönetici paneline hoş geldiniz', body: 'Lunaris Group operasyonlarını bu panelden yönetebilirsiniz. Genel Bakış ekranında sistemin genel durumunu takip edin.' },
      { title: 'Taşımaları yönetin', body: 'Yeni taşıma oluşturabilir, yük bilgilerini ve adresleri düzenleyebilir, uygun taşıyıcı firmaya teklif gönderebilirsiniz.' },
      { title: 'Taşıyıcılar, sürücüler ve araçlar', body: 'Taşıyıcı başvurularını inceleyin; firmaları, sürücüleri ve araçları yönetin. Taşımalara sürücü ve araç atayın.' },
      { title: 'Belgeler ve ödemeler', body: 'Taşıma belgelerini inceleyin, gerekli onayları verin ve teslimatı tamamlanan taşımaların ödeme süreçlerini takip edin.' },
      { title: 'Canlı GPS takibi', body: 'Canlı GPS Takibi bölümünden aktif seferlerdeki araçların konumlarını izleyebilirsiniz.' },
    ],
    carrier: [
      { title: 'Taşıyıcı paneline hoş geldiniz', body: 'Firmanızın taşıma tekliflerini, araçlarını, sürücülerini ve operasyonlarını bu panelden yönetin.' },
      { title: 'Taşıma teklifleri', body: 'Aktif teklifler bölümünden yük bilgilerini inceleyin. Teklifleri kabul edebilir veya reddedebilirsiniz. Süreli tekliflerin son yanıt zamanına dikkat edin.' },
      { title: 'Sürücü ve araç atama', body: 'Kabul edilen taşımalar için firmanızdaki uygun sürücüyü ve aracı seçerek atama yapabilirsiniz.' },
      { title: 'Araçlar ve GPS', body: 'Araç bilgilerinizi takip edin. Canlı araç haritasından konumları görüntüleyebilirsiniz.' },
      { title: 'Araç hakları ve bakım', body: 'Araç bazındaki tamamlanan taşıma sayılarını ve hak kazanımlarını inceleyin. Bakım hakkı ve kullanım koşulları araç detaylarında gösterilir.' },
    ],
    driver: [
      { title: 'Sürücü paneline hoş geldiniz', body: 'Size atanan taşımaları ve sefer işlemlerini bu panelden takip edebilirsiniz.' },
      { title: 'Sefer bilgileri', body: 'Aktif taşımanızın yük, teslimat ve adres bilgilerini inceleyin. Güncellenen adresleri kullanarak doğru noktaya gidin.' },
      { title: 'Yükleme ve teslimat belgeleri', body: 'İstenen fotoğraf ve belgeleri ilgili aşamada uygulamayla çekerek veya yükleyerek gönderin. Gümrük ve teslimat belgelerinin eksiksiz olmasına dikkat edin.' },
      { title: 'GPS takibi', body: 'Aktif seferiniz sırasında GPS takibini başlatın. Konumunuz operasyon takibi için kaydedilir. Sefer sona erdiğinde takip durdurulur.' },
      { title: 'Sefer geçmişi', body: 'Tamamlanan taşımalarınızı geçmiş bölümünden inceleyebilirsiniz. Uygulamadaki bildirimleri ve güncel sefer durumunu takip edin.' },
    ],
  },
  en: {
    admin: [
      { title: 'Welcome to the admin panel', body: 'Manage Lunaris Group operations here. Use Overview to monitor the system.' },
      { title: 'Manage transports', body: 'Create transports, edit cargo and addresses, and send offers to suitable carriers.' },
      { title: 'Carriers, drivers and vehicles', body: 'Review carrier applications, manage companies, drivers and vehicles, and assign drivers and vehicles to transports.' },
      { title: 'Documents and payments', body: 'Review transport documents, approve required items and track payments for delivered transports.' },
      { title: 'Live GPS tracking', body: 'Monitor vehicle locations during active trips from Live GPS Tracking.' },
    ],
    carrier: [
      { title: 'Welcome to the carrier panel', body: 'Manage your company transport offers, vehicles, drivers and operations here.' },
      { title: 'Transport offers', body: 'Review cargo details under active offers and accept or reject offers. Pay attention to response deadlines.' },
      { title: 'Assign drivers and vehicles', body: 'Choose an available company driver and vehicle for accepted transports.' },
      { title: 'Vehicles and GPS', body: 'Keep your vehicle details up to date and view locations on the live vehicle map.' },
      { title: 'Vehicle benefits and maintenance', body: 'Review completed transport counts and benefits for each vehicle. Maintenance eligibility and conditions are shown in vehicle details.' },
    ],
    driver: [
      { title: 'Welcome to the driver panel', body: 'Track your assigned transports and trip tasks here.' },
      { title: 'Trip information', body: 'Review active cargo, delivery and address details. Follow the latest updated addresses.' },
      { title: 'Loading and delivery documents', body: 'Submit requested photos and documents at the relevant stage. Ensure customs and delivery documents are complete.' },
      { title: 'GPS tracking', body: 'Start GPS tracking during an active trip. Your location is recorded for operations tracking. Tracking stops when the trip ends.' },
      { title: 'Transport history', body: 'Review completed transports in history and keep track of app notifications and current transport status.' },
    ],
  },
  ro: {
    admin: [
      { title: 'Bun venit în panoul de administrare', body: 'Gestionați operațiunile Lunaris Group și urmăriți starea sistemului din pagina principală.' },
      { title: 'Gestionarea transporturilor', body: 'Creați transporturi, modificați mărfurile și adresele și trimiteți oferte transportatorilor potriviți.' },
      { title: 'Transportatori, șoferi și vehicule', body: 'Verificați cererile și gestionați companiile, șoferii și vehiculele. Alocați șoferi și vehicule transporturilor.' },
      { title: 'Documente și plăți', body: 'Verificați documentele, aprobați elementele necesare și urmăriți plățile transporturilor livrate.' },
      { title: 'Urmărire GPS în timp real', body: 'Urmăriți poziția vehiculelor în cursele active din secțiunea GPS în timp real.' },
    ],
    carrier: [
      { title: 'Bun venit în panoul transportatorului', body: 'Gestionați ofertele, vehiculele, șoferii și operațiunile companiei.' },
      { title: 'Oferte de transport', body: 'Verificați detaliile încărcăturii și acceptați sau respingeți ofertele. Respectați termenele de răspuns.' },
      { title: 'Alocarea șoferilor și vehiculelor', body: 'Selectați un șofer și un vehicul disponibil pentru transporturile acceptate.' },
      { title: 'Vehicule și GPS', body: 'Actualizați datele vehiculelor și consultați pozițiile pe harta în timp real.' },
      { title: 'Beneficii și întreținere', body: 'Verificați transporturile finalizate și beneficiile fiecărui vehicul. Condițiile de întreținere sunt afișate în detalii.' },
    ],
    driver: [
      { title: 'Bun venit în panoul șoferului', body: 'Urmăriți transporturile atribuite și activitățile cursei.' },
      { title: 'Informații despre cursă', body: 'Verificați marfa, livrarea și adresele actualizate ale transportului activ.' },
      { title: 'Documente de încărcare și livrare', body: 'Trimiteți fotografiile și documentele solicitate la etapa corespunzătoare.' },
      { title: 'Urmărire GPS', body: 'Porniți urmărirea GPS în timpul unei curse active. Poziția este înregistrată pentru monitorizarea operațiunilor.' },
      { title: 'Istoricul transporturilor', body: 'Consultați transporturile finalizate și urmăriți notificările și starea curselor.' },
    ],
  },
  bg: {
    admin: [
      { title: 'Добре дошли в администраторския панел', body: 'Управлявайте операциите на Lunaris Group и следете общото състояние на системата.' },
      { title: 'Управление на превозите', body: 'Създавайте превози, редактирайте товара и адресите и изпращайте оферти до подходящи превозвачи.' },
      { title: 'Превозвачи, шофьори и автомобили', body: 'Преглеждайте кандидатурите и управлявайте фирми, шофьори и автомобили. Разпределяйте шофьори и автомобили.' },
      { title: 'Документи и плащания', body: 'Проверявайте документите, одобрявайте необходимото и следете плащанията за доставени товари.' },
      { title: 'GPS проследяване на живо', body: 'Следете местоположението на автомобилите при активни курсове.' },
    ],
    carrier: [
      { title: 'Добре дошли в панела на превозвача', body: 'Управлявайте офертите, автомобилите, шофьорите и операциите на вашата фирма.' },
      { title: 'Оферти за превоз', body: 'Преглеждайте информацията за товара и приемайте или отказвайте оферти. Следете сроковете за отговор.' },
      { title: 'Разпределяне на шофьори и автомобили', body: 'Изберете наличен шофьор и автомобил за приетите превози.' },
      { title: 'Автомобили и GPS', body: 'Поддържайте данните за автомобилите и преглеждайте местоположението им на картата.' },
      { title: 'Предимства и поддръжка', body: 'Следете завършените превози и правата за всеки автомобил. Условията за поддръжка са в подробностите.' },
    ],
    driver: [
      { title: 'Добре дошли в панела на шофьора', body: 'Следете възложените превози и задачите по курса.' },
      { title: 'Информация за курса', body: 'Проверявайте товара, доставката и актуалните адреси на активния превоз.' },
      { title: 'Документи за товарене и доставка', body: 'Изпращайте изисканите снимки и документи на съответния етап.' },
      { title: 'GPS проследяване', body: 'Стартирайте GPS проследяването по време на активен курс. Местоположението се записва за оперативно наблюдение.' },
      { title: 'История на превозите', body: 'Преглеждайте завършените превози и следете известията и състоянието на курса.' },
    ],
  },
  pl: {
    admin: [
      { title: 'Witamy w panelu administratora', body: 'Zarządzaj operacjami Lunaris Group i monitoruj ogólny stan systemu.' },
      { title: 'Zarządzanie transportami', body: 'Twórz transporty, edytuj ładunki i adresy oraz wysyłaj oferty do odpowiednich przewoźników.' },
      { title: 'Przewoźnicy, kierowcy i pojazdy', body: 'Sprawdzaj zgłoszenia oraz zarządzaj firmami, kierowcami i pojazdami. Przydzielaj kierowców i pojazdy do transportów.' },
      { title: 'Dokumenty i płatności', body: 'Sprawdzaj dokumenty, zatwierdzaj wymagane pozycje i monitoruj płatności za dostarczone transporty.' },
      { title: 'Śledzenie GPS na żywo', body: 'Monitoruj lokalizację pojazdów podczas aktywnych tras.' },
    ],
    carrier: [
      { title: 'Witamy w panelu przewoźnika', body: 'Zarządzaj ofertami transportowymi, pojazdami, kierowcami i operacjami firmy.' },
      { title: 'Oferty transportowe', body: 'Sprawdzaj szczegóły ładunku i akceptuj lub odrzucaj oferty. Zwracaj uwagę na terminy odpowiedzi.' },
      { title: 'Przydzielanie kierowców i pojazdów', body: 'Wybierz dostępnego kierowcę i pojazd dla zaakceptowanego transportu.' },
      { title: 'Pojazdy i GPS', body: 'Aktualizuj dane pojazdów i sprawdzaj ich lokalizację na mapie na żywo.' },
      { title: 'Korzyści i serwis pojazdów', body: 'Sprawdzaj liczbę ukończonych transportów i uprawnienia każdego pojazdu. Warunki serwisu są widoczne w szczegółach.' },
    ],
    driver: [
      { title: 'Witamy w panelu kierowcy', body: 'Śledź przypisane transporty i zadania podczas trasy.' },
      { title: 'Informacje o trasie', body: 'Sprawdzaj ładunek, dostawę i aktualne adresy aktywnego transportu.' },
      { title: 'Dokumenty załadunku i dostawy', body: 'Przesyłaj wymagane zdjęcia i dokumenty na odpowiednim etapie.' },
      { title: 'Śledzenie GPS', body: 'Włącz śledzenie GPS podczas aktywnej trasy. Lokalizacja jest zapisywana na potrzeby monitorowania operacji.' },
      { title: 'Historia transportów', body: 'Przeglądaj zakończone transporty oraz powiadomienia i aktualny status trasy.' },
    ],
  },
};

const LABELS: Record<Language, { open: string; next: string; back: string; skip: string; finish: string; step: string }> = {
  tr: { open: 'Kullanım Rehberi', next: 'İleri', back: 'Geri', skip: 'Atla', finish: 'Tamamla', step: 'Adım' },
  en: { open: 'User Guide', next: 'Next', back: 'Back', skip: 'Skip', finish: 'Finish', step: 'Step' },
  ro: { open: 'Ghid de utilizare', next: 'Înainte', back: 'Înapoi', skip: 'Omite', finish: 'Finalizează', step: 'Pasul' },
  bg: { open: 'Ръководство', next: 'Напред', back: 'Назад', skip: 'Пропусни', finish: 'Завърши', step: 'Стъпка' },
  pl: { open: 'Przewodnik', next: 'Dalej', back: 'Wstecz', skip: 'Pomiń', finish: 'Zakończ', step: 'Krok' },
};

export default function TutorialGuide({ role }: { role: Role }) {
  const { language } = useLanguage();
  const [userId, setUserId] = useState('');
  const [visible, setVisible] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const steps = CONTENT[language][role];
  const labels = LABELS[language];

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!active || !user) return;
        setUserId(user.id);
        const completed = await AsyncStorage.getItem(`@lunaris/tutorial/${role}/${user.id}`);
        if (active && completed !== 'done') setVisible(true);
      } catch {
        // Rehber, depolama veya oturum hatası nedeniyle uygulamayı engellemez.
      }
    };
    void load();
    return () => { active = false; };
  }, [role]);

  const close = async () => {
    if (userId) {
      try {
        await AsyncStorage.setItem(`@lunaris/tutorial/${role}/${userId}`, 'done');
      } catch {}
    }
    setVisible(false);
    setStepIndex(0);
  };

  const open = () => {
    setStepIndex(0);
    setVisible(true);
  };

  return (
    <>
      <Pressable style={styles.openButton} onPress={open}>
        <Text style={styles.openButtonText}>{labels.open}</Text>
      </Pressable>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { void close(); }}>
        <View style={styles.overlay}>
          <View style={styles.panel}>
            <Text style={styles.brand}>LUNARIS GROUP</Text>
            <Text style={styles.counter}>{labels.step} {stepIndex + 1} / {steps.length}</Text>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${((stepIndex + 1) / steps.length) * 100}%` }]} />
            </View>
            <Text style={styles.title}>{steps[stepIndex].title}</Text>
            <Text style={styles.body}>{steps[stepIndex].body}</Text>
            <View style={styles.actions}>
              <Pressable style={styles.secondaryButton} onPress={() => { void close(); }}>
                <Text style={styles.secondaryText}>{labels.skip}</Text>
              </Pressable>
              {stepIndex > 0 && (
                <Pressable style={styles.secondaryButton} onPress={() => setStepIndex(value => value - 1)}>
                  <Text style={styles.secondaryText}>{labels.back}</Text>
                </Pressable>
              )}
              <Pressable
                style={styles.primaryButton}
                onPress={() => stepIndex === steps.length - 1 ? void close() : setStepIndex(value => value + 1)}
              >
                <Text style={styles.primaryText}>{stepIndex === steps.length - 1 ? labels.finish : labels.next}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  openButton: { marginTop: 10, alignSelf: 'center', borderWidth: 1, borderColor: '#D9A441', borderRadius: 8, paddingHorizontal: 13, paddingVertical: 7 },
  openButtonText: { color: '#F0C36B', fontSize: 12, fontWeight: '700' },
  overlay: { flex: 1, backgroundColor: 'rgba(5,15,30,0.78)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  panel: { width: '100%', maxWidth: 440, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 24 },
  brand: { color: '#10243E', fontSize: 12, fontWeight: '900', letterSpacing: 2, textAlign: 'center' },
  counter: { color: '#64748B', fontSize: 12, fontWeight: '700', marginTop: 22, marginBottom: 8 },
  progressTrack: { height: 6, backgroundColor: '#E8EDF3', borderRadius: 5, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: '#D9A441', borderRadius: 5 },
  title: { color: '#10243E', fontSize: 22, fontWeight: '800', marginTop: 25, marginBottom: 12 },
  body: { color: '#475569', fontSize: 15, lineHeight: 24, minHeight: 100 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 25 },
  secondaryButton: { paddingHorizontal: 12, paddingVertical: 11 },
  secondaryText: { color: '#64748B', fontWeight: '700' },
  primaryButton: { backgroundColor: '#10243E', borderRadius: 9, paddingHorizontal: 20, paddingVertical: 12 },
  primaryText: { color: '#FFFFFF', fontWeight: '800' },
});
