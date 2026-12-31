<script setup lang="ts">
import { computed, ref } from 'vue';
import { Icon } from '@iconify/vue';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import { useI18n } from '@/i18n';
import type { NeteaseChart } from '@/services/netease/discovery';
import DesktopCoverCard from '../components/DesktopCoverCard.vue';
import DesktopSmartImage from '../components/DesktopSmartImage.vue';
import DesktopEmptyState from '../components/DesktopEmptyState.vue';
import { useDesktopText } from '../desktopText';

const props = defineProps<{ charts: NeteaseChart[] }>();
const emit = defineEmits<{ open: [id: string]; play: [chart: NeteaseChart] }>();
const { t } = useI18n();
const tr = useDesktopText();
const query = ref('');
const filterLabel = computed(() => tr('筛选榜单名称', '篩選榜單名稱', 'Filter charts by name'));
const keyword = computed(() => query.value.trim().toLowerCase());
// Preserve the service's order. Only promote charts that include a track preview.
const featured = computed(() => keyword.value ? [] : props.charts.slice(0, 4).filter(chart => chart.preview.length));
const remaining = computed(() => props.charts.filter(chart =>
  !featured.value.includes(chart) && chart.name.toLowerCase().includes(keyword.value)));
</script>

<template>
  <div data-netease-charts @keydown.space.stop>
    <div class="flex items-center justify-between gap-3 flex-wrap mb-4">
      <h2 class="dt-apple-section-title">
        {{ keyword ? t('desktop.rankings.chartsUnit', { count: remaining.length }) :
          featured.length ? tr('热门榜单', '熱門榜單', 'Featured charts') : tr('全部榜单', '全部榜單', 'All charts') }}
      </h2>
      <input v-model="query" type="search" :placeholder="filterLabel" :aria-label="filterLabel"
             class="dt-liquid-pill w-52 max-w-full px-3 h-8 rounded-full border-0 text-[13px] text-[var(--text-primary)]" />
    </div>
    <div v-if="featured.length" class="featured grid gap-4 mb-7">
      <article v-for="chart in featured" :key="chart.id" class="chart relative rounded-2xl bg-[var(--bg-subtle)]">
        <button type="button" class="open" :aria-label="chart.name" @click="emit('open', chart.id)">
          <span class="art rounded-xl overflow-hidden shadow-sm">
            <DesktopSmartImage :src="chart.coverUrl" fallback-icon="trophy" eager />
          </span>
          <span class="min-w-0 flex flex-col gap-1.5">
            <span class="flex items-baseline gap-2 pr-8 mb-1">
              <span class="truncate font-semibold text-[16px]">{{ chart.name }}</span>
              <span class="truncate text-[11px] text-[var(--text-secondary)]">{{ chart.update }}</span>
            </span>
            <span v-for="(track, index) in chart.preview" :key="index" class="flex gap-2 text-[13px] items-baseline">
              <span class="am-accent-text font-semibold tabular-nums">{{ index + 1 }}</span>
              <span class="truncate">{{ track.title }}</span>
              <span class="truncate text-[var(--text-secondary)] text-[12px]">{{ track.artist }}</span>
            </span>
          </span>
        </button>
        <button type="button" class="dt-accent-btn absolute top-3 right-3 size-8 rounded-full grid place-items-center cursor-pointer border-0"
                :aria-label="t('common.play') + ' · ' + chart.name" @click="emit('play', chart)">
          <Icon :icon="iconPlay" class="size-4" />
        </button>
      </article>
    </div>
    <h2 v-if="featured.length && remaining.length" class="dt-apple-section-title mb-4">{{ tr('更多榜单', '更多榜單', 'More charts') }}</h2>
    <div v-if="remaining.length" class="dt-cover-grid">
      <DesktopCoverCard v-for="chart in remaining" :key="chart.id" :title="chart.name" :cover-url="chart.coverUrl"
        fallback-icon="trophy" :subtitle="chart.update || t('common.songsCount', { count: chart.trackCount })"
        @open="emit('open', chart.id)" @play="emit('play', chart)" />
    </div>
    <DesktopEmptyState v-else-if="!featured.length" :title="t('search.noResults')" />
  </div>
</template>

<style scoped>
.featured { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.chart { min-width: 0; }
.open {
  display: grid;
  grid-template-columns: clamp(88px, 13cqw, 126px) minmax(0, 1fr);
  align-items: center;
  gap: 16px;
  width: 100%;
  padding: 14px;
  text-align: left;
  cursor: pointer;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: var(--text-primary);
}
.open:hover { background: var(--dt-hover-row); }
.art { aspect-ratio: 1; }
@container dtstage (max-width: 740px) {
  .featured { grid-template-columns: 1fr; }
  .open { grid-template-columns: 100px minmax(0, 1fr); gap: 12px; }
}
@container dtstage (max-width: 360px) {
  .open { grid-template-columns: minmax(0, 1fr); }
  .art { display: none; }
}
</style>
