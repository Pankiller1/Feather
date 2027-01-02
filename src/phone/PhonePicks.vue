<script setup lang="ts">
import { ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import play from '@iconify/icons-tabler/player-play-filled';
import refresh from '@iconify/icons-tabler/refresh';
import { usePlayerStore } from '@/stores/player';
import { extractPaletteFromCoverUrl } from '@/services/playback/coverPalette';
import type { Song } from '@/types/music';
import SongPicture from './SongPicture.vue';

const props = defineProps<{
  seed: { song:Song; weekly:number };
  songs:Song[];
  canRotate:boolean;
  loading:boolean;
}>();
defineEmits<{ rotate:[] }>();
const player = usePlayerStore();
const tint = ref('');
watch(() => props.seed.song.coverUrl, async (url, _, cleanup) => {
  let stale = false;
  cleanup(() => { stale = true; });
  tint.value = '';
  if (!url) return;
  const palette = await extractPaletteFromCoverUrl(url).catch(() => null);
  if (!stale && palette) tint.value = palette.fluidColors[0];
}, { immediate:true });
</script>

<template>
  <section class="picks" aria-label="因为你喜欢" :style="{ '--tint':tint || 'var(--accent)' }">
    <header>
      <button class="source" :aria-label="'播放原曲 ' + seed.song.title" @click="player.playSong(seed.song)">
        <SongPicture :image="seed.song.coverUrl" :name="seed.song.title" />
        <span class="reason">
          <b>因为你喜欢<wbr><span>《{{ seed.song.title }}》</span></b>
          <small>{{ seed.song.artist }} · {{ seed.weekly ? '近 7 天听了 ' + seed.weekly + ' 次' : '来自我喜欢' }}</small>
        </span>
      </button>
      <button v-if="canRotate" aria-label="换一组" class="round-tool" :disabled="loading" @click="$emit('rotate')">
        <Icon :icon="refresh" />
      </button>
      <button class="round-tool" aria-label="播放全部" @click="player.playQueue(songs,0,'sequence')"><Icon :icon="play" /></button>
    </header>
    <div class="rail">
      <button v-for="(song,i) in songs" :key="song.hash" @click="player.playQueue(songs,i,'sequence')">
        <SongPicture :image="song.coverUrl" :name="song.title" />
        <b :class="{ current:player.currentSong?.id === song.id }">{{ song.title }}</b>
        <small>{{ song.artist }}</small>
      </button>
    </div>
  </section>
</template>

<style scoped>
.picks { position:relative; isolation:isolate; margin-top:24px; }
.picks::before { content:''; position:absolute; inset:-32px calc(-1 * var(--edge)) -20px; z-index:-1;
  background:radial-gradient(ellipse 95% 56% at 14% 46%,var(--tint),transparent); opacity:var(--page-light); }
header,.source { display:flex; align-items:center; }
header { margin-right:-4px; }
.source { flex:1; gap:11px; text-align:left; }
.source,.reason,.rail button { min-width:0; }
.picture { flex:none; width:44px; height:44px; border-radius:11px; box-shadow:0 3px 10px #10122a13; }
b,small { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
b { font-size:clamp(16px,4.8vw,21px); font-weight:680; letter-spacing:-.4px; }
.reason b { white-space:normal; line-height:1.3; }
.reason b span { display:inline-block; vertical-align:bottom; white-space:nowrap; max-width:100%; overflow:hidden; text-overflow:ellipsis; }
small { margin-top:4px; font-size:12px; color:var(--text-secondary); }
.rail { display:grid; grid-auto-flow:column; grid-auto-columns:min(32vw,164px); gap:13px; overflow-x:auto;
  scroll-snap-type:x proximity; margin:8px calc(-1 * var(--edge)) 0; padding:5px var(--edge) 8px; scroll-padding-inline:var(--edge); }
.rail button { text-align:left; scroll-snap-align:start; }
.rail .picture { width:100%; height:auto; aspect-ratio:1; border-radius:15px; font-size:28px; transition:transform .2s; }
.rail button:active .picture { transform:scale(.95); }
.rail b { font-size:15px; font-weight:580; letter-spacing:0; margin-top:9px; }
.current { color:var(--ink); }
</style>
