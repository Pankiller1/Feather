<script setup lang="ts">
import { ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import music from '@iconify/icons-tabler/music';
import add from '@iconify/icons-tabler/playlist-add';
import pin from '@iconify/icons-tabler/player-skip-forward';
import remove from '@iconify/icons-tabler/x';
import { useUiStore } from '@/stores/ui';
import { usePlayerStore } from '@/stores/player';
import type { Song } from '@/types/music';

const props = defineProps<{ songs: Song[]; queue?: boolean; picker?: boolean; compact?: boolean; paged?: boolean }>();
defineEmits<{ select: [song: Song, index: number] }>();
const player = usePlayerStore();
const ui = useUiStore();
const limit = ref(80);
watch(() => props.songs, () => { limit.value = 80; });
</script>

<template>
  <div class="songs">
    <div v-for="(song, i) in songs.slice(0, paged ? songs.length : limit)" :key="song.id + ':' + i" class="song"
      :class="{ current: queue ? player.currentIndex === i : player.currentSong?.id === song.id }">
      <button class="track" @click="$emit('select', song, i)">
        <span class="art"><Icon :icon="music" /><img v-if="song.coverUrl" :key="song.coverUrl" :src="song.coverUrl" loading="lazy" alt="" @error="($event.target as HTMLImageElement).hidden = true"></span>
        <span class="description"><b>{{ song.title }}</b><small>{{ song.artist }}{{ song.album ? ' · ' + song.album : '' }}</small></span>
      </button>
      <button v-if="picker" class="order" @click="player.appendToQueue(song)">点歌</button>
      <button v-else-if="queue" aria-label="移出队列" @click="player.removeFromQueue(i)"><Icon :icon="remove" /></button>
      <button v-if="!queue && !compact" :aria-label="picker ? '优先唱' : '下一首播放'" @click="player.addToQueueNext(song)"><Icon :icon="pin" /></button>
      <button v-if="!queue" aria-label="加入歌单" @click="ui.addToPlaylistSongs = [song]"><Icon :icon="add" /></button>
    </div>
    <button v-if="!paged && songs.length > limit" class="more" @click="limit += 100">显示更多</button>
  </div>
</template>

<style scoped>
.song, .track { display:flex; align-items:center; min-width:0; }
.song { min-height:64px; gap:2px; }
.track { text-align:left; flex:1; gap:13px; padding:8px 0; }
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
