import React from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '../../i18n/LanguageContext';

const content = {
  tr: {
    title: 'TAŞIYICI ÇALIŞMA MODELİ',
    subtitle: 'Süreçlerimizde Şeffaflık, Güven ve Dijital Kolaylık',
    back: 'GERİ DÖN',
    levels: [
      {
        level: 'SEVİYE 1',
        title: 'ESNEK / SPOT',
        subtitle: '(Giriş Seviyesi)',
        items: [
          'Serbest çalışma, yük seçme özgürlüğü',
          '1 – 30 gün arası vade',
          'Spot piyasa teklifleri',
          'Quick Pay (%6,5 kesinti ile 4 günde ödeme)*',
          'Bakım Hakkı: 10 sorunsuz yük teslimi sonrası aktif (Hakedişten düşülür)',
        ],
      },
      {
        level: 'SEVİYE 2',
        title: 'BAĞLI ARAÇ',
        subtitle: '(Tam Zamanlı)',
        items: [
          'Aracı sisteme bağlama',
          'Öncelikli 15 güne kadar vade (nadiren 30 gün)',
          'Düzenli yük akışı',
          'Quick Pay (%6,5 kesinti ile 4 günde ödeme)*',
          'Bakım Hakkı: Doğrudan aktif (Hakedişten düşülür)',
        ],
      },
      {
        level: 'SEVİYE 3',
        title: 'VIP / SABİT HAT',
        subtitle: '(Sözleşmeli)',
        items: [
          'Plaka bazlı sabit hat',
          '30 gün standart ödeme vadesi',
          'Yük garantisi ve atama önceliği',
          'Quick Pay (En düşük kesinti / özel oran)*',
          'Bakım Hakkı: Doğrudan aktif (Hakedişten düşülür)',
          '20 sorunsuz yükte 6–12 aylık sabit hatlara kontenjan dahilinde alım fırsatı',
        ],
      },
    ],
    importantTitle: 'ÖNEMLİ BİLGİLER VE ÇALIŞMA KOŞULLARI',
    important: [
      'QuickPay Açılışı: QuickPay ödeme sistemi 15 Şubat 2027 tarihinde kullanıma açılacaktır.',
      'Quick Pay Kapsamı: 4 günde ödeme seçeneği %6,5 kesinti ile uygulanır ve yalnızca Avrupa’dan alınan yükler için geçerlidir.',
      'Bakım Hakkı: Taşıyıcının içerideki hakediş tutarı kadar bakım yaptırabilmesini sağlar ve tutar hakedişten mahsup edilir.',
      'Lojistik faaliyetimiz devam etmekte olup, dijital yük-evrak eşleştirme sistemimizle hizmet vermekteyiz.',
      'Sistem kayıt ve başvuruları 10 Ocak itibarıyla başlayacaktır.',
    ],
    contactTitle: 'Hemen Başvurun & Detaylı Bilgi Alın',
    email: 'İletişim E-posta: lunarisgroup1@gmail.com',
    website: 'www.lunarisgrouplogistics.com',
  },
  en: {
    title: 'CARRIER WORKING MODEL',
    subtitle: 'Transparency, Trust and Digital Convenience in Our Processes',
    back: 'GO BACK',
    levels: [
      {
        level: 'LEVEL 1',
        title: 'FLEXIBLE / SPOT',
        subtitle: '(Entry Level)',
        items: [
          'Freelance work and freedom to choose loads',
          'Payment terms between 1 and 30 days',
          'Spot market offers',
          'Quick Pay (payment in 4 days with a 6.5% deduction)*',
          'Maintenance Right: Activated after 10 trouble-free load deliveries (deducted from receivables)',
        ],
      },
      {
        level: 'LEVEL 2',
        title: 'ASSIGNED VEHICLE',
        subtitle: '(Full-Time)',
        items: [
          'Connect the vehicle to the system',
          'Priority payment term of up to 15 days (rarely 30 days)',
          'Regular flow of loads',
          'Quick Pay (payment in 4 days with a 6.5% deduction)*',
          'Maintenance Right: Active immediately (deducted from receivables)',
        ],
      },
      {
        level: 'LEVEL 3',
        title: 'VIP / FIXED ROUTE',
        subtitle: '(Contract-Based)',
        items: [
          'Fixed route based on vehicle registration plate',
          '30-day standard payment term',
          'Load guarantee and assignment priority',
          'Quick Pay (lowest deduction / special rate)*',
          'Maintenance Right: Active immediately (deducted from receivables)',
          'After 20 trouble-free loads, opportunity to join 6–12 month fixed routes, subject to available capacity',
        ],
      },
    ],
    importantTitle: 'IMPORTANT INFORMATION AND WORKING CONDITIONS',
    important: [
      'QuickPay Launch: The QuickPay payment system will become available on February 15, 2027.',
      'Quick Pay Scope: The 4-day payment option is subject to a 6.5% deduction and is valid only for loads picked up in Europe.',
      'Maintenance Right: Allows the carrier to receive maintenance up to the amount of outstanding receivables; the cost is deducted from receivables.',
      'Our logistics operations are ongoing, and we provide services through our digital load-document matching system.',
      'System registration and applications will begin on January 10.',
    ],
    contactTitle: 'Apply Now & Get Detailed Information',
    email: 'Contact Email: lunarisgroup1@gmail.com',
    website: 'www.lunarisgrouplogistics.com',
  },
  ro: {
    title: 'MODEL DE COLABORARE CU TRANSPORTATORII',
    subtitle: 'Transparență, încredere și simplitate digitală în procesele noastre',
    back: 'ÎNAPOI',
    levels: [
      {
        level: 'NIVELUL 1',
        title: 'FLEXIBIL / SPOT',
        subtitle: '(Nivel de intrare)',
        items: [
          'Activitate independentă și libertatea de a alege încărcăturile',
          'Termen de plată între 1 și 30 de zile',
          'Oferte de pe piața spot',
          'Quick Pay (plată în 4 zile cu un comision de 6,5%)*',
          'Drept de întreținere: activ după 10 livrări fără probleme (se deduce din suma de încasat)',
        ],
      },
      {
        level: 'NIVELUL 2',
        title: 'VEHICUL ALOCAT',
        subtitle: '(Normă întreagă)',
        items: [
          'Înregistrarea vehiculului în sistem',
          'Prioritate pentru termen de plată de până la 15 zile (rareori 30 de zile)',
          'Flux regulat de încărcături',
          'Quick Pay (plată în 4 zile cu un comision de 6,5%)*',
          'Drept de întreținere: activ direct (se deduce din suma de încasat)',
        ],
      },
      {
        level: 'NIVELUL 3',
        title: 'VIP / RUTĂ FIXĂ',
        subtitle: '(Pe bază de contract)',
        items: [
          'Rută fixă pe baza numărului de înmatriculare',
          'Termen standard de plată de 30 de zile',
          'Garanția încărcăturilor și prioritate la alocare',
          'Quick Pay (cel mai mic comision / tarif special)*',
          'Drept de întreținere: activ direct (se deduce din suma de încasat)',
          'După 20 de încărcături fără probleme, oportunitate de acces la rute fixe de 6–12 luni, în limita locurilor disponibile',
        ],
      },
    ],
    importantTitle: 'INFORMAȚII IMPORTANTE ȘI CONDIȚII DE COLABORARE',
    important: [
      'Lansare QuickPay: Sistemul de plată QuickPay va deveni disponibil la 15 februarie 2027.',
      'Condiții Quick Pay: Opțiunea de plată în 4 zile se aplică cu un comision de 6,5% și este valabilă numai pentru încărcăturile preluate din Europa.',
      'Drept de întreținere: Permite efectuarea întreținerii în limita sumei de încasat disponibile, iar costul se deduce din aceasta.',
      'Activitatea noastră logistică este în desfășurare și oferim servicii prin sistemul nostru digital de asociere a încărcăturilor cu documentele.',
      'Înregistrările și înscrierile în sistem vor începe începând cu 10 ianuarie.',
    ],
    contactTitle: 'Înscrieți-vă acum și solicitați informații detaliate',
    email: 'E-mail de contact: lunarisgroup1@gmail.com',
    website: 'www.lunarisgrouplogistics.com',
  },
  bg: {
    title: 'МОДЕЛ НА РАБОТА С ПРЕВОЗВАЧИ',
    subtitle: 'Прозрачност, доверие и дигитално улеснение в нашите процеси',
    back: 'НАЗАД',
    levels: [
      {
        level: 'НИВО 1',
        title: 'ГЪВКАВО / SPOT',
        subtitle: '(Входно ниво)',
        items: [
          'Свободна работа и свобода при избора на товари',
          'Срок на плащане от 1 до 30 дни',
          'Оферти от спот пазара',
          'Quick Pay (плащане до 4 дни с удръжка от 6,5%)*',
          'Право на поддръжка: активира се след 10 безпроблемни доставки на товари (приспада се от дължимото възнаграждение)',
        ],
      },
      {
        level: 'НИВО 2',
        title: 'ПРИКРЕПЕНО ПРЕВОЗНО СРЕДСТВО',
        subtitle: '(Пълно работно време)',
        items: [
          'Регистриране на превозното средство в системата',
          'Приоритетен срок на плащане до 15 дни (рядко 30 дни)',
          'Редовен поток от товари',
          'Quick Pay (плащане до 4 дни с удръжка от 6,5%)*',
          'Право на поддръжка: активно директно (приспада се от дължимото възнаграждение)',
        ],
      },
      {
        level: 'НИВО 3',
        title: 'VIP / ФИКСИРАН МАРШРУТ',
        subtitle: '(По договор)',
        items: [
          'Фиксиран маршрут според регистрационния номер',
          'Стандартен срок на плащане от 30 дни',
          'Гарантирани товари и приоритет при разпределение',
          'Quick Pay (най-ниска удръжка / специална ставка)*',
          'Право на поддръжка: активно директно (приспада се от дължимото възнаграждение)',
          'След 20 безпроблемни товара възможност за включване във фиксирани маршрути за 6–12 месеца според наличните места',
        ],
      },
    ],
    importantTitle: 'ВАЖНА ИНФОРМАЦИЯ И УСЛОВИЯ НА РАБОТА',
    important: [
      'Стартиране на QuickPay: Системата за плащане QuickPay ще бъде достъпна от 15 февруари 2027 г.',
      'Условия за Quick Pay: Плащането до 4 дни се прилага с удръжка от 6,5% и е валидно само за товари, взети от Европа.',
      'Право на поддръжка: Позволява извършване на поддръжка до размера на наличното дължимо възнаграждение, като сумата се приспада от него.',
      'Логистичната ни дейност продължава и предоставяме услуги чрез нашата дигитална система за съпоставяне на товари и документи.',
      'Регистрацията и кандидатстването в системата ще започнат от 10 януари.',
    ],
    contactTitle: 'Кандидатствайте сега и получете подробна информация',
    email: 'Имейл за контакт: lunarisgroup1@gmail.com',
    website: 'www.lunarisgrouplogistics.com',
  },
  pl: {
    title: 'MODEL WSPÓŁPRACY Z PRZEWOŹNIKAMI',
    subtitle: 'Przejrzystość, zaufanie i cyfrowe ułatwienia w naszych procesach',
    back: 'WRÓĆ',
    levels: [
      {
        level: 'POZIOM 1',
        title: 'ELASTYCZNY / SPOT',
        subtitle: '(Poziom początkowy)',
        items: [
          'Praca niezależna i swoboda wyboru ładunków',
          'Termin płatności od 1 do 30 dni',
          'Oferty z rynku spot',
          'Quick Pay (płatność w ciągu 4 dni przy potrąceniu 6,5%)*',
          'Prawo do serwisu: aktywowane po 10 bezproblemowych dostawach (potrącane z należnego wynagrodzenia)',
        ],
      },
      {
        level: 'POZIOM 2',
        title: 'POJAZD PRZYPISANY',
        subtitle: '(Pełny etat)',
        items: [
          'Przypisanie pojazdu do systemu',
          'Priorytetowy termin płatności do 15 dni (rzadko 30 dni)',
          'Regularny przepływ ładunków',
          'Quick Pay (płatność w ciągu 4 dni przy potrąceniu 6,5%)*',
          'Prawo do serwisu: aktywne od razu (potrącane z należnego wynagrodzenia)',
        ],
      },
      {
        level: 'POZIOM 3',
        title: 'VIP / STAŁA TRASA',
        subtitle: '(Na podstawie umowy)',
        items: [
          'Stała trasa przypisana do numeru rejestracyjnego',
          'Standardowy termin płatności wynoszący 30 dni',
          'Gwarancja ładunków i priorytet przydziału',
          'Quick Pay (najniższe potrącenie / stawka specjalna)*',
          'Prawo do serwisu: aktywne od razu (potrącane z należnego wynagrodzenia)',
          'Po 20 bezproblemowych ładunkach możliwość dołączenia do stałych tras na 6–12 miesięcy, w ramach dostępnego limitu',
        ],
      },
    ],
    importantTitle: 'WAŻNE INFORMACJE I WARUNKI WSPÓŁPRACY',
    important: [
      'Uruchomienie QuickPay: System płatności QuickPay będzie dostępny od 15 lutego 2027 r.',
      'Zakres Quick Pay: Opcja płatności w ciągu 4 dni wiąże się z potrąceniem 6,5% i dotyczy wyłącznie ładunków odbieranych z Europy.',
      'Prawo do serwisu: Umożliwia wykonanie obsługi serwisowej do wysokości dostępnego należnego wynagrodzenia; koszt jest od niego potrącany.',
      'Nasza działalność logistyczna jest kontynuowana, a usługi świadczymy za pomocą cyfrowego systemu dopasowywania ładunków i dokumentów.',
      'Rejestracja w systemie i składanie zgłoszeń rozpoczną się 10 stycznia.',
    ],
    contactTitle: 'Zgłoś się już teraz i uzyskaj szczegółowe informacje',
    email: 'E-mail kontaktowy: lunarisgroup1@gmail.com',
    website: 'www.lunarisgrouplogistics.com',
  },
} as const;

export default function CarrierAnnouncementsScreen() {
  const router = useRouter();
  const { language } = useLanguage();
  const t = content[language];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.brand}>LUNARIS GROUP</Text>
        <Text style={styles.headerTitle}>{t.title}</Text>
        <Text style={styles.subtitle}>{t.subtitle}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {t.levels.map((level, index) => (
          <View key={level.level} style={styles.levelCard}>
            <View style={styles.levelHeader}>
              <Text style={styles.levelName}>{level.level}</Text>
              <Text style={styles.levelTitle}>{level.title}</Text>
              <Text style={styles.levelSubtitle}>{level.subtitle}</Text>
            </View>
            <View style={styles.levelBody}>
              {level.items.map((item, itemIndex) => (
                <View key={itemIndex} style={styles.bulletRow}>
                  <Text style={styles.check}>✓</Text>
                  <Text style={styles.bulletText}>{item}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>{t.importantTitle}</Text>
          <View style={styles.infoBody}>
            {t.important.map((item, index) => (
              <View key={index} style={styles.bulletRow}>
                <Text style={styles.dot}>•</Text>
                <Text style={styles.bulletText}>{item}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.contactCard}>
          <Text style={styles.contactTitle}>{t.contactTitle}</Text>
          <Text style={styles.contactText}>{t.email}</Text>
          <Text style={styles.contactText}>{t.website}</Text>
        </View>

        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backText}>{t.back}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  header: {
    backgroundColor: '#102B50',
    paddingTop: 48,
    paddingHorizontal: 20,
    paddingBottom: 24,
    borderBottomWidth: 4,
    borderBottomColor: '#D9A441',
  },
  brand: {
    color: '#D9A441',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.5,
    textAlign: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 18,
  },
  subtitle: {
    color: '#F3C96B',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
  },
  content: {
    padding: 14,
    paddingBottom: 35,
  },
  levelCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#DCE3EA',
    elevation: 2,
  },
  levelHeader: {
    backgroundColor: '#173D69',
    padding: 15,
    alignItems: 'center',
  },
  levelName: {
    color: '#F4B83F',
    fontSize: 16,
    fontWeight: '900',
  },
  levelTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 4,
  },
  levelSubtitle: {
    color: '#FFFFFF',
    fontSize: 13,
    marginTop: 3,
  },
  levelBody: {
    padding: 15,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  check: {
    color: '#173D69',
    fontSize: 20,
    fontWeight: '900',
    marginRight: 9,
    lineHeight: 23,
  },
  bulletText: {
    color: '#17212F',
    fontSize: 14,
    lineHeight: 21,
    flex: 1,
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 3,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#DCE3EA',
    elevation: 2,
  },
  infoTitle: {
    backgroundColor: '#102B50',
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
    padding: 14,
  },
  infoBody: {
    padding: 15,
  },
  dot: {
    color: '#173D69',
    fontSize: 20,
    fontWeight: '900',
    marginRight: 9,
    lineHeight: 22,
  },
  contactCard: {
    backgroundColor: '#102B50',
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    borderBottomWidth: 4,
    borderBottomColor: '#D9A441',
  },
  contactTitle: {
    color: '#F4B83F',
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 9,
  },
  contactText: {
    color: '#FFFFFF',
    fontSize: 14,
    marginTop: 4,
  },
  backButton: {
    backgroundColor: '#D9A441',
    borderRadius: 10,
    padding: 15,
    alignItems: 'center',
  },
  backText: {
    color: '#102B50',
    fontWeight: '900',
    fontSize: 15,
  },
});
