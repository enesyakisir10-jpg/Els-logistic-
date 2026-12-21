import React from 'react';
import { ScrollView, Pressable, Text } from 'react-native';
import { LANGUAGES, useLanguage } from '../i18n/LanguageContext';

export default function LanguageSelector() {
  const { language, setLanguage } = useLanguage();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 10,
        gap: 8,
      }}
    >
      {LANGUAGES.map((item) => {
        const selected = language === item.code;

        return (
          <Pressable
            key={item.code}
            onPress={() => setLanguage(item.code)}
            style={{
              paddingHorizontal: 11,
              paddingVertical: 7,
              borderRadius: 20,
              backgroundColor: selected ? '#D9A441' : 'rgba(255,255,255,0.12)',
              borderWidth: 1,
              borderColor: selected ? '#D9A441' : 'rgba(255,255,255,0.3)',
            }}
          >
            <Text style={{
              color: selected ? '#172B4D' : '#FFFFFF',
              fontSize: 12,
              fontWeight: '700',
            }}>
              {item.flag} {item.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
