import type { LanguageOption } from '../types/i18n';

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: 'fr',
    nativeName: 'Français',
    dir: 'ltr',
    flag: '🇫🇷',
  },
  {
    code: 'ar',
    nativeName: 'العربية',
    dir: 'rtl',
    flag: '🇸🇦',
  },
  {
    code: 'en',
    nativeName: 'English (RTL)',
    dir: 'rtl',
    flag: '🇬🇧',
  },
];

export const DEFAULT_LANGUAGE = 'fr';
export const STORAGE_LANG_KEY = 'transcendence_lng';
