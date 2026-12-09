import { useTranslation } from 'react-i18next';
import { getLanguageDirection } from '../i18n';
import type { TextDirection } from '../types/i18n';

/**
 * Returns the active text direction ('ltr' | 'rtl') and a boolean helper.
 */
export function useDirection(): { dir: TextDirection; isRtl: boolean } {
  const { i18n } = useTranslation();
  const dir = getLanguageDirection(i18n.language);
  return {
    dir,
    isRtl: dir === 'rtl',
  };
}
