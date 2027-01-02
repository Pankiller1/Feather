import { computed, inject, type InjectionKey } from 'vue';
import { translateKey, useI18n, type EffectiveLocale } from '@/i18n';

import { replayMonthLabel } from '@/stores/monthlyReplay';
import type { EchoPage } from './report';

export const echoLocale: InjectionKey<EffectiveLocale> = Symbol('echoLocale');
export const pad = (n: number) => String(n).padStart(2, '0');
export function useEchoText() {
  const locale = inject(echoLocale, undefined);
  const app = useI18n();
  const effectiveLocale = computed(() => locale ?? app.effectiveLocale.value);
  const t: typeof app.t = (key, params) => translateKey(effectiveLocale.value, key, params);
  const tr = (cn:string, tw:string, en:string) =>
    effectiveLocale.value === 'en' ? en : effectiveLocale.value === 'zh-TW' ? tw : cn;
  function name(id: string) {
    return id.length === 4 ? id + tr(' 年度特刊',' 年度特刊',' Annual') : replayMonthLabel(id, effectiveLocale.value);
  }
  function duration(seconds: number) {
    if (seconds > 0 && seconds < 60) return Math.max(1,Math.round(seconds)) + tr(' 秒',' 秒',' sec');
    const m = Math.round(seconds / 60);
    return m < 60 ? t('stats.durMin', { m }) : t('stats.durHourMin', { h: Math.floor(m / 60), m: m % 60 });
  }
  function title(page: EchoPage) {
    return {
      cover: tr('封面','封面','Cover'),
      time: tr('听歌时光','聽歌時光','Listening time'),
      clock: tr('一天之中','一天之中','Time of day'),
      calendar: tr('听歌日历','聽歌日曆','Listening calendar'),
      streak: tr('连续听歌','連續聽歌','Listening streak'),
      album: tr('一张唱片','一張唱片','Album spotlight'),
      returns: tr('不约而同','不約而同','Back on rotation'),
      reunion: tr('久别重逢','久別重逢','Reunion'),
      song: tr('最常听的歌','最常聽的歌','Most played'),
      artist: tr('常听歌手','常聽歌手','Top artist'),
      repeat: tr('连续重听','連續重聽','On repeat'),
      first: tr('初听记录','初聽紀錄','First logged'),
      companion: tr('一路相伴','一路相伴','Across the year'),
      months: tr('每月代表曲','每月代表曲','Month by month'),
      compare: tr('历年同期','歷年同期','Year over year'),
      ranking: tr('常听曲目','常聽曲目','Top songs'),
      back: tr('重温这一期','重溫這一期','Listen again'),
    }[page];
  }
  return { t, tr, name, duration, title, effectiveLocale };
}
