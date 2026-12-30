<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconPause from '@iconify/icons-tabler/player-pause-filled';
import iconNext from '@iconify/icons-tabler/player-track-next';
import iconHeart from '@iconify/icons-tabler/heart';
import iconHeartFilled from '@iconify/icons-tabler/heart-filled';
import iconLoader from '@iconify/icons-tabler/loader-2';
import iconFocus from '@iconify/icons-tabler/focus-2';
import iconLeaf from '@iconify/icons-tabler/leaf';
import iconMoon from '@iconify/icons-tabler/moon';
import iconRain from '@iconify/icons-tabler/cloud-rain';
import iconCoffee from '@iconify/icons-tabler/coffee';
import iconTrain from '@iconify/icons-tabler/train';
import { useI18n } from '@/i18n';
import { useNeteaseStore } from '@/stores/netease';
import { usePlayerStore } from '@/stores/player';
import { roamModes, type RoamMode } from '@/services/netease/catalog';
import { useDesktopText } from '../desktopText';
import DesktopStationArt from '../components/DesktopStationArt.vue';
import DesktopSmartImage from '../components/DesktopSmartImage.vue';
import NeteaseTracks from './NeteaseTracks.vue';

const { t } = useI18n();
const tr = useDesktopText();
const player = usePlayerStore();
const account = useNeteaseStore();
const active = computed(() => player.neteaseRadio?.kind === 'roam' ? player.neteaseRadio.mode : null);
const selected = ref<RoamMode>(active.value ?? 'default');
watch(active, mode => { if (mode) selected.value = mode; });
const current = computed(() => active.value === selected.value ? player.currentSong : null);
const upcoming = computed(() => current.value ? player.queue.slice(player.currentIndex + 1, player.currentIndex + 7) : []);
const labels = computed(() => ({
  default: tr('默认', '預設', 'For you'), familiar: tr('熟悉', '熟悉', 'Familiar'), explore: tr('探索', '探索', 'Explore'),
  focus: tr('专注', '專注', 'Focus'), relax: tr('放松', '放鬆', 'Relax'), sleep: tr('助眠', '助眠', 'Sleep'),
  rain: tr('雨天', '雨天', 'Rain'), coffee: tr('咖啡馆', '咖啡館', 'Café'), commute: tr('通勤', '通勤', 'Commute'),
}));
const icons = [iconFocus, iconLeaf, iconMoon, iconRain, iconCoffee, iconTrain];
const loading = computed(() => player.radioLoading || !!current.value && player.isResolving);
const liked = computed(() => player.isSongFavorite(current.value));

async function start(mode: RoamMode) {
  if (!account.loggedIn) return account.openLogin();
  selected.value = mode;
  await player.startNeteaseRadio({ kind: 'roam', mode });
  if (active.value && !player.radioLoading) selected.value = active.value;
}

function toggle() {
  if (!account.loggedIn) return account.openLogin();
  if (current.value) void player.togglePlay();
  else void start(selected.value);
}
</script>

<template>
  <div class="h-full dt-scroll px-8 pt-5 pb-28 dt-stage-pad" data-netease-view="roam" @keydown.space.stop>
    <div class="dt-stage-container">
      <h1 class="dt-apple-title mb-5">{{ t('desktop.nav.roam') }}</h1>
      <section class="station relative isolate overflow-hidden rounded-2xl flex items-center text-white">
        <DesktopStationArt station="fm" class="absolute inset-0 w-full h-full -z-20" />
        <div class="absolute inset-0 -z-10 shade" />
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 text-[12px] font-semibold text-white/80">
            {{ t('platforms.netease') }} · {{ labels[selected] }}
          </div>
          <h2 class="m-0 mt-3 truncate text-[26px] font-bold tracking-tight" :title="current?.title">
            {{ current?.title || tr('为你连续推荐', '為你連續推薦', 'Your personal station') }}
          </h2>
          <div class="truncate mt-1 text-[14px] text-white/80">
            {{ current?.artist || (account.loggedIn ? tr('选择模式或场景，即刻开播', '選擇模式或情境，即刻播放', 'Choose a mode or scene to start.')
              : tr('登录后，聆听你的私人漫游', '登入後，聆聽你的私人漫遊', 'Sign in to listen to your station.')) }}
          </div>
          <div class="flex items-center flex-wrap gap-2 mt-6">
            <button type="button" class="main" data-netease-roam-play :disabled="loading" @click="toggle">
              <Icon :icon="loading ? iconLoader : current && player.isPlaying ? iconPause : iconPlay"
                    class="size-4" :class="{ 'animate-spin': loading }" />
              {{ !account.loggedIn ? tr('扫码登录', '掃碼登入', 'Sign in') : loading ? t('desktop.fm.tuning') :
                current && player.isPlaying ? t('desktop.fm.pauseRoam') : t('desktop.fm.startRoam') }}
            </button>
            <template v-if="current && account.loggedIn">
              <button type="button" :aria-label="t('desktop.dock.next')" :title="t('desktop.dock.next')"
                      :disabled="loading" @click="player.next()"><Icon :icon="iconNext" class="size-4" /></button>
              <button type="button" :aria-pressed="liked" :disabled="player.isFavoriteBusy(current)"
                      :title="liked ? t('desktop.dock.unlike') : t('desktop.dock.like')"
                      @click="player.toggleFavorite(current)">
                <Icon :icon="liked ? iconHeartFilled : iconHeart" class="size-4.5" :class="{ 'text-rose-300': liked }" />
              </button>
            </template>
          </div>
        </div>
        <div v-if="current?.coverUrl" class="art overflow-hidden shrink-0 rounded-xl shadow-xl">
          <DesktopSmartImage :src="current.coverUrl" :size="360" eager />
        </div>
      </section>
      <div class="flex flex-wrap gap-2 my-5" role="group" :aria-label="t('desktop.nav.roam')">
        <button v-for="(mode, index) in roamModes" :key="mode" type="button" class="choice"
                :disabled="player.radioLoading" :data-netease-roam-mode="mode"
                :aria-pressed="selected === mode" @click="start(mode)">
          <Icon v-if="index >= 3" :icon="icons[index - 3]" class="size-4" />
          {{ labels[mode] }}
        </button>
      </div>
      <template v-if="upcoming.length">
        <h2 class="dt-apple-section-title mb-2">{{ tr('接下来播放', '接下來播放', 'Up next') }}</h2>
        <NeteaseTracks queued :songs="upcoming" :active-index="-1" :offset="0"
                       @play="player.playQueueIndex(player.currentIndex + 1 + $event)"
                       @enqueue="player.moveQueueItemNext(player.currentIndex + 1 + $event)" />
      </template>
    </div>
  </div>
</template>

<style scoped>
.station { padding: clamp(22px, 4cqw, 42px); gap: 5cqw; background: #231768; }
.shade { background: linear-gradient(100deg, #150c55ed, #21165b80 55%, transparent); }
.art { width: clamp(110px, 22cqw, 190px); aspect-ratio: 1; }
button {
  border: 0; border-radius: 999px; height: 36px; min-width: 36px; display: inline-flex; align-items: center;
  justify-content: center; gap: 6px; cursor: pointer; background: #ffffff29; color: inherit; font-size: 13px; font-weight: 600;
}
button.main { padding: 0 16px; background: white; color: #29186c; }
button:disabled { cursor: default; opacity: .65; }
.station button:enabled:hover { box-shadow: inset 0 0 0 2px #b1a7ff; }
.choice { padding: 0 15px; background: var(--bg-subtle); color: var(--text-primary); }
.choice:enabled:hover { background: var(--dt-hover-row); }
.choice[aria-pressed="true"] { color: var(--accent-fg); background: var(--accent); }
@container dtstage (max-width: 460px) { .art { display: none; } }
</style>
