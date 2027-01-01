<script setup lang="ts">
import { Icon } from '@iconify/vue';
import heart from '@iconify/icons-tabler/heart-filled';
import right from '@iconify/icons-tabler/chevron-right';
import PlaylistCover from '@/components/PlaylistCover.vue';
import { getPlaylistCacheKey } from '@/services/playback/playlistCoverResolver';
import type { PlaylistSummary } from '@/types/music';

defineProps<{ lists: PlaylistSummary[]; layout: 'rail' | 'list' | 'grid' }>();
const emit = defineEmits<{ open: [list: PlaylistSummary, source: HTMLElement | null] }>();
function open(event: MouseEvent, list: PlaylistSummary) {
  emit('open', list, (event.currentTarget as HTMLElement).querySelector<HTMLElement>('.tile'));
}
</script>

<template>
  <div class="collections" :class="layout">
    <button v-for="list in lists" :key="list.id" @click="open($event, list)">
      <span class="tile" :class="{ favorite: list.isFavorite }">
        <Icon v-if="list.isFavorite" :icon="heart" />
        <PlaylistCover v-else :playlist-key="getPlaylistCacheKey(list)" :cover-url="list.coverUrl" />
      </span>
      <span class="caption">
        <b>{{ list.isFavorite ? '我喜欢的音乐' : list.name }}</b>
        <small v-if="layout !== 'rail'">{{ list.trackCount || list.isOwner ? list.trackCount + ' 首' : '' }}{{ list.creator && !list.isOwner ? (list.trackCount ? ' · ' : '') + list.creator : '' }}</small>
      </span>
      <Icon v-if="layout === 'list'" :icon="right" />
    </button>
  </div>
</template>

<style scoped>
.collections { display:grid; }
button { display:block; min-width:0; text-align:left; }
.tile { display:block; width:100%; aspect-ratio:1; border-radius:16px; overflow:hidden; box-shadow:0 3px 12px #10112a0b; transition:transform .22s; }
button:active .tile { transform:scale(.94); }
.caption { display:block; min-width:0; margin-top:9px; }
b { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; font-size:14px; line-height:1.42; font-weight:560; }
small { display:block; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; font-size:12px; color:var(--text-secondary); margin-top:4px; }
.rail { grid-auto-flow:column; grid-auto-columns:min(38vw,184px); align-items:start; overflow-x:auto; margin-inline:calc(-1 * var(--edge)); padding:4px var(--edge) 10px; gap:14px; scroll-snap-type:x proximity; scroll-padding-inline:var(--edge); }
.rail button { scroll-snap-align:start; }
.grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:22px 16px; align-items:start; padding-top:6px; }
.list button { display:flex; gap:14px; align-items:center; min-height:74px; overflow:hidden; contain:paint; }
.list .tile { flex:none; width:56px; border-radius:12px; }
.list .caption { flex:1; margin:0; }
.list b { font-size:16px; -webkit-line-clamp:1; }
.list button > svg { color:var(--text-tertiary); font-size:18px; }
.tile.favorite { display:grid; place-items:center; background:linear-gradient(145deg,#ffac91,#f74765 65%,#dc2b68); color:white; font-size:25px; }
</style>
