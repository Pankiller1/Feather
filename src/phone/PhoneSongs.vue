<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { queueWindow, ROW_HEIGHT } from './queue';
import { Icon } from '@iconify/vue';
import music from '@iconify/icons-tabler/music';
import add from '@iconify/icons-tabler/playlist-add';
import pin from '@iconify/icons-tabler/player-skip-forward';
import remove from '@iconify/icons-tabler/x';
import { useUiStore } from '@/stores/ui';
import { usePlayerStore } from '@/stores/player';
import type { Song } from '@/types/music';

const props = defineProps<{ songs: Song[]; queue?: boolean; picker?: boolean; compact?: boolean; numbered?: boolean; paged?: boolean;
  viewport?: { top:number; height:number } }>();
defineEmits<{ select: [song: Song, index: number] }>();
const player = usePlayerStore();
const ui = useUiStore();
const limit = ref(80);
watch(() => props.songs, () => { limit.value = 80; });
const windowed = computed(() => {
  const { songs, viewport } = props;
  if (!viewport) return { rows:songs.slice(0,props.paged ? songs.length : limit.value), start:0 };
  const indices = queueWindow(songs.length,viewport.top,viewport.height);
  const start = indices[0] ?? 0;
  const end = start + indices.length;
  return {
    start, rows:songs.slice(start,end),
    style:{ paddingTop:start * ROW_HEIGHT + 'px', paddingBottom:(songs.length-end) * ROW_HEIGHT + 'px',
      '--row-height':ROW_HEIGHT + 'px' },
  };
});
</script>

<template>
  <div class="songs" :style="windowed.style">
    <div v-for="(song, i) in windowed.rows" :key="song.id + ':' + (windowed.start + i)" class="song"
      :class="{ current: queue ? player.currentIndex === windowed.start + i : player.currentSong?.id === song.id }">
      <button class="track" @click="$emit('select', song, windowed.start + i)">
        <span v-if="numbered" class="num">{{ windowed.start + i + 1 }}</span>
        <span v-else class="art"><Icon :icon="music" /><img v-if="song.coverUrl" :key="song.coverUrl" :src="song.coverUrl" loading="lazy" alt="" @error="($event.target as HTMLImageElement).hidden = true"></span>
        <span class="description"><b>{{ song.title }}</b><small>{{ song.artist }}{{ song.album ? ' · ' + song.album : '' }}</small></span>
      </button>
      <button v-if="picker" class="order" @click="player.appendToQueue(song)">点歌</button>
      <button v-else-if="queue" aria-label="移出队列" @click="player.removeFromQueue(i)"><Icon :icon="remove" /></button>
      <button v-if="!queue && !compact" :aria-label="picker ? '优先唱' : '下一首播放'" @click="player.addToQueueNext(song)"><Icon :icon="pin" /></button>
      <button v-if="!queue" aria-label="加入歌单" @click="ui.addToPlaylistSongs = [song]"><Icon :icon="add" /></button>
    </div>
    <button v-if="!viewport && !paged && songs.length > limit" class="more" @click="limit += 100">显示更多</button>
  </div>
</template>

<style scoped>
.song, .track { display:flex; align-items:center; min-width:0; }
.song { min-height:64px; height:var(--row-height,auto); gap:2px; }
.track { text-align:left; flex:1; gap:13px; padding:8px 0; }
.num { min-width:28px; text-align:center; font-size:15px; font-variant-numeric:tabular-nums; color:var(--text-secondary); }
.art { flex:none; position:relative; background:var(--bg-subtle); width:46px; height:46px; border-radius:10px; display:grid; place-items:center; overflow:hidden; }
.art img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
.description { min-width:0; }
b, small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
b { font-size:15px; font-weight:550; }
.current b { color:var(--ink); }
small { margin-top:4px; font-size:12px; color:var(--text-secondary); }
button:not(.track) { height:44px; min-width:41px; display:grid; place-items:center; color:var(--text-secondary); font-size:21px; }
button.order, button.more { color:var(--ink); font-size:14px; font-weight:600; }
button.more { width:100%; }
</style>
