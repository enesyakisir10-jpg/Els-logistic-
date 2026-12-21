import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useState } from 'react';

export type Language = 'tr' | 'en' | 'ro' | 'bg' | 'pl';

export const LANGUAGES: { code: Language; flag: string; label: string }[] = [
  { code: 'tr', flag: '🇹🇷', label: 'Türkçe' },
  { code: 'en', flag: '🇬🇧', label: 'English' },
  { code: 'ro', flag: '🇷🇴', label: 'Română' },
  { code: 'bg', flag: '🇧🇬', label: 'Български' },
  { code: 'pl', flag: '🇵🇱', label: 'Polski' },
];

type LanguageContextValue = {
  language: Language;
  setLanguage: (language: Language) => void;
};

const STORAGE_KEY = '@lunaris/app-language';

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>('tr');

  useEffect(() => {
    let mounted = true;

    AsyncStorage.getItem(STORAGE_KEY)
      .then(saved => {
        if (
          mounted &&
          saved &&
          LANGUAGES.some(item => item.code === saved)
        ) {
          setLanguageState(saved as Language);
        }
      })
      .catch(() => {
        // Dil tercihi okunamazsa varsayılan Türkçe kullanılır.
      });

    return () => {
      mounted = false;
    };
  }, []);

  const setLanguage = (nextLanguage: Language) => {
    setLanguageState(nextLanguage);
    AsyncStorage.setItem(STORAGE_KEY, nextLanguage).catch(() => {
      // Kayıt başarısız olsa bile seçim mevcut oturumda uygulanır.
    });
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);

  if (!context) {
    throw new Error('useLanguage must be used inside LanguageProvider');
  }

  return context;
}
