<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import iconHistory from '@iconify/icons-tabler/history';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import { useDesktopText } from '../desktopText';
import type { HomeMemory } from '@/utils/homeRecommendations';
import DesktopSmartImage from './DesktopSmartImage.vue';

const props = defineProps<{ memory: HomeMemory }>();
defineEmits<{ play: [] }>();
const tr = useDesktopText();
const song = computed(() => props.memory.song);
const playLabel = computed(() => tr('再听一次', '再聽一次', 'Play again'));
const caption = computed(() => {
  const item = props.memory;
  if ('daysSinceAdded' in item) {
    const n = item.daysSinceAdded;
    return tr(`你在 ${n} 天前收藏了这首歌`, `你在 ${n} 天前收藏了這首歌`, `Added to your favorites ${n} days ago`);
  }
  const { count, daysAway } = item;
  return tr(
    `在 Feather 听过 ${count} 次，上次是 ${daysAway} 天前`,
    `在 Feather 聽過 ${count} 次，上次是 ${daysAway} 天前`,
    `${count} ${count === 1 ? 'play' : 'plays'} in Feather · Last played ${daysAway} days ago`,
  );
});
</script>

<template>
  <section class="memory" data-desktop-home-memory>
    <div class="sleeve" aria-hidden="true">
      <div class="record" />
      <div class="jacket">
        <DesktopSmartImage :src="song.coverUrl" fallback-icon="disc" />
      </div>
    </div>
    <div class="min-w-0">
      <h2 class="flex items-center gap-1.5 text-[13px] font-semibold am-accent-text">
        <Icon :icon="iconHistory" class="w-4 h-4" />
        {{ tr('好久不见', '好久不見', 'Long time no see') }}
      </h2>
      <div class="track" :title="song.title + ' · ' + song.artist">
        <strong class="truncate">{{ song.title }}</strong>
        <span class="truncate">{{ song.artist }}</span>
      </div>
      <p class="caption">{{ caption }}</p>
    </div>
    <button type="button" :aria-label="playLabel + ' · ' + song.title" @click="$emit('play')">
      <Icon :icon="iconPlay" class="w-4 h-4 translate-x-[0.5px]" />
      <span>{{ playLabel }}</span>
    </button>
  </section>
</template>

<style scoped>
.memory {
  --side: clamp(82px, 10cqi, 112px);
  display: grid;
  grid-template-columns: calc(var(--side) * 1.35) minmax(0, 1fr) auto;
  align-items: center;
  gap: clamp(16px, 3cqi, 36px);
  padding: 18px clamp(18px, 3cqi, 36px) 18px 20px;
  border-radius: var(--dt-radius-card);
  background: linear-gradient(110deg, #db8c4116, transparent 60%, #ae507309), var(--bg-subtle);
  color: var(--text-primary);
  position: relative;
  isolation: isolate;
}
.sleeve { position: relative; height: var(--side); }
.jacket {
  position: relative;
  width: var(--side);
  height: 100%;
  border-radius: 6%;
  overflow: hidden;
  box-shadow: 2px 3px 8px #180f1633;
}
.record {
  position: absolute;
  right: 0;
  top: 2%;
  height: 96%;
  aspect-ratio: 1;
  border-radius: 50%;
  background:
    radial-gradient(circle, #dba475 0 21%, transparent 22%),
    repeating-radial-gradient(circle, transparent 0 1px, #ffffff19 1.5px 2px),
    conic-gradient(from 45deg, #1b191f, #514e54 10%, #121117 27%, #302e33 38%, #121117 50%, #585358 60%, #121117 76%, #1b191f);
  box-shadow: inset 0 0 0 2px #19191c, 1px 2px 5px #22162224;
}
.track { display: flex; align-items: baseline; gap: 10px; margin: 4px 0; }
.track strong { font-size: clamp(18px, 2.5cqi, 24px); line-height: 1.35; letter-spacing: -.02em; }
.track span { font-size: 14px; color: var(--text-secondary); }
.caption { font-size: 13px; color: var(--text-secondary); line-height: 1.5; }
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 16px;
  font-size: 13px;
  font-weight: 600;
  border-radius: 999px;
  border: 0;
  color: var(--accent-fg);
  background: var(--accent);
  cursor: pointer;
}
button::after { content: ""; position: absolute; inset: 0; border-radius: var(--dt-radius-card); }
button:hover { background: color-mix(in srgb, var(--accent) 90%, black); }
@media (prefers-reduced-motion: no-preference) {
  .record { transition: transform .3s var(--dt-ease-apple); }
  .memory:hover .record { transform: translateX(6%) rotate(22deg); }
}
@container dtstage (max-width: 560px) {
  .memory { --side: 70px; padding: 14px; gap: 12px; }
  .track { display: grid; gap: 0; }
  .track span, .caption { font-size: 12px; }
  button { width: 34px; padding: 0; }
  button span { display: none; }
}
@container dtstage (max-width: 380px) {
  .memory { grid-template-columns: var(--side) minmax(0, 1fr) auto; --side: 50px; gap: 10px; }
  .record { display: none; }
}
</style>
