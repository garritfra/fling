import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { currentLanguage, isLanguage, languageFromLocale, setCurrentLanguage, subscribe, translators, type Language } from './core';

const STORAGE_KEY = 'language';

/** Applies the language chosen on this device, or the device language if none was chosen. */
export async function loadLanguage(): Promise<void> {
  const stored = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  setCurrentLanguage(isLanguage(stored) ? stored : languageFromLocale(Intl.DateTimeFormat().resolvedOptions().locale));
}

export function changeLanguage(language: Language): void {
  setCurrentLanguage(language);
  AsyncStorage.setItem(STORAGE_KEY, language).catch((error) => console.warn('Could not store the language', error));
}

export function useI18n() {
  const language = useSyncExternalStore(subscribe, currentLanguage);
  return { language, t: translators[language] };
}

export { compareText, currentLanguage, languages, t, type Language, type Translate, type TranslationKey } from './core';
