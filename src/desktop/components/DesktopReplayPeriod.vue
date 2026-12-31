<script setup lang="ts">
import { computed, provide, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconPlayerPlayFilled from '@iconify/icons-tabler/player-play-filled';
import iconPlaylistAdd from '@iconify/icons-tabler/playlist-add';
import iconPhoto from '@iconify/icons-tabler/photo';
import { useI18n } from '@/i18n';
import { echoSystem } from '@/native/echoSystem';
import { isDesktopRuntime } from '@/platform/runtime';
import { tauriSystemBridge } from '@/platform/tauriBridges';
import { usePlayerStore } from '@/stores/player';
import { useStatsStore } from '@/stores/stats';
import { replayMonthLabel, useMonthlyReplayStore } from '@/stores/monthlyReplay';
import { useUiStore } from '@/stores/ui';
import { listAvailableMonthKeys } from '@/utils/monthlyReport';
import { collectPeriodTracks, compareReplayYears, periodStart, periodSummary, replaySelection, type ReplaySpan } from '@/utils/replayPeriod';
import { renderReplayPoster } from '@/utils/replayPoster';
import type { Song } from '@/types/music';
import { useDesktopText } from '@/desktop/desktopText';
import { useDesktopMixesStore } from '@/desktop/desktopMixesStore';
import type { useReplayCatalog } from '@/desktop/useReplayCatalog';
import DesktopSegmentedGlider from './DesktopSegmentedGlider.vue';

const props = defineProps<{ catalog: ReturnType<typeof useReplayCatalog> }>();
const router = useRouter();
const { t, effectiveLocale } = useI18n();
const stats = useStatsStore();
const player = usePlayerStore();
const ui = useUiStore();
const replay = useMonthlyReplayStore();
const mixes = useDesktopMixesStore();
const span = ref<ReplaySpan>('month');
const selected = ref('');
const saving = ref(false);
const expanded = ref(false);
const visibleRows = ref(50);

const tr = useDesktopText();
const spans = computed(() => [
  { id: 'month', label: tr('月度', '月度', 'Month') },
  { id: 'quarter', label: tr('季度', '季度', 'Quarter') },
  { id: 'year', label: tr('年度', '年度', 'Year') },
]);
const available = computed(() => listAvailableMonthKeys(stats.monthly, replay.now));
const month = computed(() => available.value.includes(selected.value) ? selected.value : replay.latest);
const start = computed(() => periodStart(month.value, span.value));
const periods = computed(() => [...new Set(available.value.map(m => periodStart(m, span.value)))]);
provide(replaySelection, { month: selected, play: props.catalog.play });
watch(() => replay.requestedMonth, value => { if (value) span.value = 'month'; });
watch(() => stats.archiveScope, () => { selected.value = ''; span.value = 'month'; });
watch([start, span], () => { expanded.value = false; visibleRows.value = 50; });

function selectPeriod(event: Event) {
  const key = (event.target as HTMLSelectElement).value;
  selected.value = available.value.find(m => periodStart(m, span.value) === key) || '';
}

function periodLabel(key: string) {
  if (span.value === 'year') return key.slice(0, 4) + tr(' 年', ' 年', '');
  if (span.value === 'quarter') return key.slice(0, 4) + ' Q' + Math.ceil(Number(key.slice(-2)) / 3);
  return replayMonthLabel(key, effectiveLocale.value);
}
function duration(seconds: number) {
  const mins = Math.max(seconds > 0 ? 1 : 0, Math.round(seconds / 60));
  return mins < 60 ? t('stats.durMin', { m: mins }) : t('stats.durHourMin', { h: Math.floor(mins / 60), m: mins % 60 });
}

// Rebuild rankings only on a play, archive merge or period switch. Clock ticks
// update the chart without scanning all of the user's song references again.
const period = shallowRef<ReturnType<typeof collectPeriodTracks>>();
watch([start, span, () => stats.songs], () => {
  period.value = collectPeriodTracks(start.value, span.value, stats.monthly, stats.listenedTracks);
}, { immediate: true });
const summary = computed(() => periodSummary(period.value?.months || [], stats.monthly));
const comparison = computed(() => span.value === 'year'
  ? compareReplayYears(period.value?.months || [], stats.monthly, replay.current)
  : null);
const summaryText = computed(() => [
  duration(summary.value.seconds),
  t('monthly.playsCount', { count: summary.value.plays }),
  summary.value.days + tr(' 天', ' 天', ' days'),
].join('   ·   '));
const peak = computed(() => Math.max(1, ...summary.value.trend.map(item => item.seconds)));
const ranked = computed(() => (period.value?.ranking || []).map(stat => ({ stat, song: props.catalog.resolve(stat) })));
const playable = computed(() => ranked.value.map(item => item.song).filter((s): s is Song => Boolean(s)));
const missing = computed(() => ranked.value.length - playable.value.length);
const memories = computed(() => {
  const { first, repeat, artist } = period.value || {};
  const list: { title: string; text: string; detail: string }[] = [];
  if (first) {
    const date = new Date(first.firstPlayedAt).toLocaleDateString(effectiveLocale.value, { month: 'short', day: 'numeric' });
    list.push({ title: tr('本机初听记录', '本機初聽紀錄', 'First logged on this device'), text: first.song.title, detail: date + ' · ' + first.song.artist });
  }
  if (repeat) list.push({
    title: tr('连续重听', '連續重聽', 'On repeat'), text: repeat.song.title,
    detail: repeat.count + tr(' 次', ' 次', ' in a row') + ' · ' + repeat.song.artist,
  });
  if (artist) list.push({ title: tr('常听歌手', '常聽歌手', 'Top artist'), text: artist[0], detail: t('monthly.playsCount', { count: artist[1] }) });
  const peak = summary.value.peakHour;
  if (span.value !== 'month' && peak) {
    const time = (hour: number) => String(hour % 24).padStart(2, '0') + ':00';
    list.push({
      title: tr('常听时段', '常聽時段', 'Peak listening time'),
      text: time(peak.hour) + ' – ' + time(peak.hour + 1), detail: duration(peak.seconds),
    });
  }
  return list;
});

function openMonth(key: string) {
  selected.value = key;
  span.value = 'month';
}

async function saveMix() {
  if (saving.value || !playable.value.length) return;
  saving.value = true;
  try {
    const id = await mixes.savePlaylist('Replay · ' + periodLabel(start.value), playable.value);
    ui.showToast(tr('已保存至智能歌单', '已儲存到智慧型播放列表', 'Saved to mixes'), 4500, {
      actionLabel: tr('查看', '檢視', 'View'),
      onAction: () => void router.push({ path: '/desktop/mixes', query: { id } }),
    });
  } catch {
    ui.showToast(tr('未能保存歌单', '無法儲存播放列表', 'Could not save playlist'));
  } finally {
    saving.value = false;
  }
}

async function savePoster() {
  if (saving.value || !period.value?.ranking.length) return;
  saving.value = true;
  try {
    const activity = span.value === 'month'
      ? Array.from({ length: new Date(+start.value.slice(0, 4), +start.value.slice(-2), 0).getDate() },
          (_, i) => stats.monthly[start.value]?.days[start.value + '-' + String(i + 1).padStart(2, '0')]?.seconds || 0)
      : summary.value.trend.map(item => item.seconds);
    const data = renderReplayPoster(periodLabel(start.value), summaryText.value, period.value.ranking, activity);
    const filename = 'Feather_Replay_' + start.value + '_' + span.value + '_' + Date.now() + '.png';
    const { saved, path } = isDesktopRuntime()
      ? await tauriSystemBridge.saveImageToPictures(data, filename)
      : { saved: await echoSystem.saveImageToGallery(data, filename), path: '' };
    if (!saved) throw new Error('Image not saved');
    ui.showToast(tr('已导出 Replay 海报', '已匯出 Replay 海報', 'Replay poster exported'), 4500, path ? {
      actionLabel: tr('在访达中显示', '在 Finder 中顯示', 'Show in Finder'),
      onAction: () => void tauriSystemBridge.revealInFolder(path),
    } : undefined);
  } catch {
    ui.showToast(tr('未能保存海报', '無法儲存海報', 'Could not save poster'));
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="period" data-desktop-replay-period>
    <div class="period-tools">
      <DesktopSegmentedGlider :model-value="span" :options="spans" @update:model-value="span = $event as ReplaySpan" />
      <select v-if="span !== 'month'" :value="start" :aria-label="tr('选择时间', '選擇時間', 'Select period')" @change="selectPeriod">
        <option v-for="key in periods" :key="key" :value="key">{{ periodLabel(key) }}</option>
      </select>
      <div class="period-actions" v-if="ranked.length">
        <button type="button" :disabled="!playable.length" class="play" @click="player.playQueue(playable, 0, 'sequence')">
          <Icon :icon="iconPlayerPlayFilled" />{{ t('desktop.hero.playAll') }} · {{ playable.length }}
        </button>
        <button type="button" :disabled="saving || !playable.length" @click="saveMix">
          <Icon :icon="iconPlaylistAdd" />{{ tr('存为歌单', '存為播放列表', 'Save playlist') }}
        </button>
        <button type="button" :disabled="saving" @click="savePoster">
          <Icon :icon="iconPhoto" />{{ tr('导出海报', '匯出海報', 'Export poster') }}
        </button>
      </div>
    </div>
    <slot v-if="span === 'month'" />
    <div v-else class="period-hero">
      <div class="period-intro">
        <span>FEATHER &nbsp; / &nbsp; {{ span === 'quarter' ? 'QUARTERLY' : 'YEARLY' }} REPLAY</span>
        <h2>{{ periodLabel(start) }}</h2>
        <p>{{ summary.seconds || summary.plays ? summaryText : tr(
          '这段时间还没有听歌记录。', '這段時間還沒有聽歌紀錄。', 'No listening history for this period yet.'
        ) }}</p>
      </div>
      <div class="period-trend" :aria-label="tr('每月听歌时长', '每月聽歌時長', 'Monthly listening time')">
        <button
          v-for="point in summary.trend" :key="point.month" type="button"
          :disabled="!available.includes(point.month)"
          :title="replayMonthLabel(point.month, effectiveLocale) + ' · ' + duration(point.seconds)"
          :aria-label="replayMonthLabel(point.month, effectiveLocale) + ' · ' + duration(point.seconds)"
          @click="openMonth(point.month)"
        >
          <i :style="{height: Math.max(3, point.seconds / peak * 92) + 'px'}" />
          <span>{{ point.month.slice(-2) }}</span>
        </button>
      </div>
    </div>
    <div v-if="memories.length" class="period-memories">
      <div v-for="memory in memories" :key="memory.title">
        <span>{{ memory.title }}</span>
        <b :title="memory.text">{{ memory.text }}</b>
        <small>{{ memory.detail }}</small>
      </div>
    </div>
    <div v-if="comparison" class="year-comparison">
      <div>
        <b>{{ tr('历年同期', '歷年同期', 'Year over year') }}</b>
        <small>
          {{ tr('共同存档月份', '共同封存月份', 'Matching archived months') }}
          {{ comparison.months.join(' · ') }}
        </small>
      </div>
      <div v-for="record in [comparison.previous, comparison.selected]" :key="record.year">
        <b>{{ record.year }} · {{ duration(record.seconds) }}</b>
        <small v-if="record.topArtist">{{ tr('常听歌手', '常聽歌手', 'Top artist') }} · {{ record.topArtist }}</small>
      </div>
    </div>
    <div v-if="ranked.length" class="period-list dt-grouped-card">
      <button type="button" class="list-toggle" :aria-expanded="expanded" @click="expanded = !expanded">
        <b>{{ tr('本期曲目', '本期曲目', 'Track list') }} · {{ ranked.length }}</b>
        <span v-if="missing">{{ missing }} {{ tr('首缺少音源，播放和保存时跳过', '首缺少音源，播放和儲存時略過', 'unavailable and skipped') }}</span>
        <strong>{{ expanded ? tr('收起', '收起', 'Collapse') : tr('展开', '展開', 'Show all') }}</strong>
      </button>
      <div v-if="expanded" class="ranking">
        <button
          v-for="({ stat, song }, index) in ranked.slice(0, visibleRows)" :key="stat.key" type="button"
          @click="catalog.play(stat)"
        >
          <small>{{ index + 1 }}</small>
          <b>{{ stat.title }}</b>
          <span>{{ stat.artist }}</span>
          <small>{{ song ? stat.count + '×' : tr('查找', '尋找', 'Find') }}</small>
        </button>
        <button v-if="visibleRows < ranked.length" type="button" class="more" @click="visibleRows += 50">
          {{ tr('显示更多', '顯示更多', 'Show more') }}
        </button>
      </div>
    </div>
    <p class="count-note">{{ tr('新记录按实际播放进度统计，听满 30 秒或半首即计一次。往期回顾以已存档的记录为准。', '新紀錄依實際播放進度統計，聽滿 30 秒或半首即計一次。過往回顧以已儲存的紀錄為準。', 'New plays count after 30 seconds or half a track, whichever comes first. Earlier reports reflect the available archive.') }}</p>
  </section>
</template>

<style scoped>
.period { display: grid; grid-template-columns: minmax(0, 1fr); gap: 15px; }
.period-tools, .period-actions, .list-toggle, .period-hero { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.period-actions { margin-left: auto; gap: 7px; }
.period-actions button, select {
  display: inline-flex; gap: 6px; align-items: center; border: none; cursor: pointer;
  background: var(--bg-subtle); color: var(--text-primary); font-size: 12px;
  font-weight: 600; padding: 0 13px; min-height: 33px; border-radius: 20px;
}
.period-actions .play { background: var(--accent); color: var(--accent-fg); }
.period-actions button:disabled { opacity: .45; cursor: default; }
.period-actions button:not(:disabled):hover { filter: brightness(.92); }
.period-hero {
  padding: clamp(28px, 5cqw, 65px); justify-content: space-between; color: #fff3df;
  border-radius: var(--dt-radius-group, 20px); gap: 40px;
  background: linear-gradient(118deg, #791725, #cb3042 72%, #df614b);
}
.period-intro > span { font-size: 11px; letter-spacing: .12em; font-weight: 700; }
.period-intro h2 { margin: 13px 0; letter-spacing: -.04em; font-size: clamp(36px, 5.6cqw, 76px); line-height: 1.1; }
.period-intro p { margin: 0; font-size: 14px; font-weight: 600; }
.period-trend { max-width: 450px; flex: 1 1 240px; display: flex; align-items: end; height: 128px; gap: 5px; }
.period-trend button {
  display: flex; flex-direction: column; justify-content: flex-end; align-items: center; flex: 1;
  padding: 0; height: 100%; border: 0; background: transparent; color: inherit;
  font-size: 11px; min-width: 0; gap: 8px; font-variant-numeric: tabular-nums;
}
.period-trend i { width: 90%; max-width: 47px; border-radius: 5px; background: currentColor; }
.period-trend button:disabled { opacity: .45; }
.period-trend button:not(:disabled) { cursor: pointer; }
.period-trend button:not(:disabled):hover { color: #ffce8c; }
.period-memories, .year-comparison { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr)); gap: 14px; padding: 6px 0; }
.year-comparison { font-size: 13px; border-top: 1px solid var(--hairline); padding-top: 16px; }
.year-comparison > div { padding: 0 16px; min-width: 0; }
.year-comparison small { display: block; margin-top: 4px; color: var(--text-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.period-memories > div { min-width: 0; padding-left: 16px; border-left: 2px solid var(--accent); }
.period-memories b, .period-memories span, .period-memories small, .ranking b, .ranking span {
  display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.period-memories b { font-size: 17px; margin: 5px 0; }
.period-memories span, .period-memories small, .list-toggle span, .ranking span, .ranking small, .count-note { color: var(--text-secondary); font-size: 12px; }
.list-toggle, .ranking button {
  width: 100%; border: 0; background: transparent; color: var(--text-primary);
  text-align: left; cursor: pointer; padding: 14px 20px; font-size: 13px;
}
.list-toggle strong { color: var(--accent); margin-left: auto; font-size: 12px; }
.ranking { max-height: 340px; overflow-y: auto; }
.ranking button {
  display: grid; grid-template-columns: 32px 1fr 35% 48px; align-items: center;
  padding: 11px 20px; gap: 8px; border-top: 1px solid var(--hairline);
}
.ranking small:last-child { text-align: right; }
.ranking button.more { display: block; color: var(--accent); text-align: center; font-weight: 600; }
.ranking button:hover, .list-toggle:hover { background: var(--dt-hover-row); }
.count-note { margin: 0; line-height: 1.55; }
@container dtstage (max-width: 710px) {
  .period-actions { margin-left: 0; }
  .period-tools { justify-content: space-between; }
  .period-trend { max-width: none; }
}
</style>
