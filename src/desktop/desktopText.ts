import { useI18n } from '@/i18n';

export function useDesktopText() {
  const { effectiveLocale } = useI18n();
  return (cn: string, tw: string, en: string) =>
    effectiveLocale.value === 'en' ? en : effectiveLocale.value === 'zh-TW' ? tw : cn;
}
