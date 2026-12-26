<script setup lang="ts">
import { computed } from 'vue';
import { extractDistinctCoversFromSongs } from '@/services/playback/playlistCoverResolver';
import type { Song } from '@/types/music';
import DesktopSmartImage from './DesktopSmartImage.vue';
import type { MixPreset } from '../smartMixes';

const props = defineProps<{ motif: MixPreset | 'saved' | 'smart'; songs?: Song[] }>();
const covers = computed(() => {
  if (!props.songs) return [];
  const images = extractDistinctCoversFromSongs(props.songs);
  return images.length === 4 ? images : images.slice(0, 1);
});
</script>

<template>
  <div v-if="covers.length" class="mix-art collage" :class="{ grid4: covers.length === 4 }" aria-hidden="true">
    <DesktopSmartImage v-for="url in covers" :key="url" :src="url" />
  </div>
  <svg v-else viewBox="0 0 160 160" :class="['mix-art', motif]" fill="none" aria-hidden="true">
    <g v-if="motif === 'repeat'" transform="rotate(-30 80 80)">
      <circle v-for="n in 12" :key="n" :cx="23+n*8" cy="80" r="53" stroke="currentColor" stroke-width="2.3" :opacity="0.35+n*.05" />
      <circle cx="119" cy="80" r="11" fill="currentColor" />
    </g>
    <g v-else-if="motif === 'rediscover'">
      <g v-for="n in 18" :key="n" :transform="'rotate('+n*10+' 80 80)'">
        <ellipse rx="67" ry="23" cx="80" cy="80" stroke="currentColor" stroke-width="1.3" />
      </g>
    </g>
    <g v-else-if="motif === 'unheard'" transform="rotate(-32 80 80)">
      <rect v-for="n in 11" :key="n" :x="20+10*n" :y="79-5*n" width="7" :height="10*n" rx="3.5"
        fill="currentColor" :opacity="0.23+n*.07" />
    </g>
    <g v-else-if="motif === 'midnight'">
      <circle cx="106" cy="52" r="26" fill="#ffdfab" />
      <path v-for="n in 15" :key="n" d="M-12 89Q29 42 80 84T174 73" :transform="'translate(0 '+(n*5-7)+')'"
        stroke="currentColor" :opacity="1-n*.044" stroke-width="1.8" />
      <path d="M30 33l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="white" />
    </g>
    <g v-else-if="motif === 'lossless'">
      <path v-for="n in 20" :key="n" d="M-14 92C46 110 47 0 85 83S145 69 176 52" stroke="currentColor"
        :transform="'translate(0 '+(n*3-28)+')'" stroke-width="1.6" :opacity="0.33+n*.03" />
    </g>
    <g v-else-if="motif === 'anniversary'">
      <path d="M14 92a66 66 0 0 1 132 0" fill="currentColor" />
      <path v-for="n in 9" :key="n" :d="'M'+(14+n*5)+' '+(91+n*6)+'h'+(132-n*10)" :stroke-width="5-n*.4" stroke="currentColor" />
    </g>
    <g v-else>
      <circle v-for="n in 13" :key="n" cx="80" cy="80" :r="16+n*4" stroke="currentColor" :opacity=".15+n*.055" />
      <circle cx="80" cy="80" r="16" fill="currentColor" />
    </g>
  </svg>
</template>

<style scoped>
.mix-art { display: block; width: 100%; aspect-ratio: 1; color: #def7ff; background: linear-gradient(140deg,#71a9be,#254567); }
.collage { display:grid; overflow:hidden; grid-template: minmax(0,1fr) / minmax(0,1fr); }
.grid4 { grid-template: repeat(2,minmax(0,1fr)) / repeat(2,minmax(0,1fr)); }
.repeat { color: #ffe7b1; background: linear-gradient(135deg,#ff8748,#da2043); }
.rediscover { color: #f8ddff; background: linear-gradient(130deg,#c888cb,#573293); }
.unheard { color: #d4fff6; background: linear-gradient(140deg,#5ed3d8,#145adc); }
.midnight { color: #a6b8ff; background: linear-gradient(140deg,#16183b,#5953af); }
.lossless { color: #dbffd5; background: linear-gradient(135deg,#1bb19c,#075554); }
.anniversary { color: #fff3c3; background: linear-gradient(145deg,#ffb33f,#dc5639); }
.saved { background: linear-gradient(135deg,#a4988e,#402f42); }
</style>
