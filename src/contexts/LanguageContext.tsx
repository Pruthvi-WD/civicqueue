import React, { createContext, useContext, useEffect, useState } from 'react';
import en from '../locales/en.json';
import hi from '../locales/hi.json';
import kn from '../locales/kn.json';
import { LanguageCode } from '../types/civicqueue';

const DICTIONARIES = { en, hi, kn } as const;
const STORAGE_KEY = 'civicqueue_lang';

interface LanguageContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (path: string) => string;
  pickLocalized: (
    row: Record<string, unknown>,
    baseKey: string
  ) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'hi' || saved === 'kn' || saved === 'en' ? saved : 'en';
  });

  const setLanguage = (lang: LanguageCode) => {
    setLanguageState(lang);
    localStorage.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  };

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const t = (dotPath: string): string => {
    const parts = dotPath.split('.');
    let node: unknown = DICTIONARIES[language];
    for (const part of parts) {
      if (node && typeof node === 'object' && part in node) {
        node = (node as Record<string, unknown>)[part];
      } else {
        node = undefined;
        break;
      }
    }
    if (typeof node === 'string') return node;

    // Fallback to English if missing
    let fallback: unknown = DICTIONARIES.en;
    for (const part of parts) {
      if (fallback && typeof fallback === 'object' && part in fallback) {
        fallback = (fallback as Record<string, unknown>)[part];
      } else {
        return dotPath;
      }
    }
    return typeof fallback === 'string' ? fallback : dotPath;
  };

  const pickLocalized = (row: Record<string, unknown>, baseKey: string): string => {
    const key = `${baseKey}_${language}`;
    const fallbackKey = `${baseKey}_en`;
    const val = row[key];
    if (typeof val === 'string' && val.trim().length > 0) return val;
    const fb = row[fallbackKey];
    return typeof fb === 'string' ? fb : '';
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, pickLocalized }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
