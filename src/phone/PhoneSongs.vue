<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { queueWindow, ROW_HEIGHT } from './queue';
import { Icon } from '@iconify/vue';
import music from '@iconify/icons-tabler/music';
import add from '@iconify/icons-tabler/music-plus';
import pin from '@iconify/icons-tabler/player-skip-forward';
import remove from '@iconify/icons-tabler/x';
import { useUiStore } from '@/stores/ui';
import { usePlayerStore } from '@/stores/player';
import check from '@iconify/icons-tabler/check';
import heart from '@iconify/icons-tabler/heart';
import unlike from '@iconify/icons-tabler/heart-minus';
import person from '@iconify/icons-tabler/user';
import disc from '@iconify/icons-tabler/disc';
import trash from '@iconify/icons-tabler/trash';
import PhonePopup from './PhonePopup.vue';
import { canRemoveSong, openSongPage, sameRecording, type SongPage } from './songActions';
import { useLongPress } from './useLongPress';
import { usePlaylistsStore } from '@/stores/playlists';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { useAccountsStore } from '@/stores/accounts';
import type { PlaylistSummary, Song } from '@/types/music';

const props = defineProps<{ songs: Song[]; queue?: boolean; picker?: boolean; compact?: boolean; numbered?: boolean; paged?: boolean;
  playlist?:PlaylistSummary | null; marked?:number;
  viewport?: { top:number; height:number } }>();
const emit = defineEmits<{ select: [song: Song, index: number]; action:[]; removed:[song:Song] }>();
const player = usePlayerStore();
const ui = useUiStore();
const lists = usePlaylistsStore();
const accounts = useAccountsStore();
const openPage = inject(openSongPage);
const selected = shallowRef<Song>();
const anchor = shallowRef<HTMLElement>();
const confirming = ref(false);
const saving = ref(false);
const canRemove = computed(() => !!selected.value && accounts.isLoggedIn && canRemoveSong(props.playlist, selected.value));
const liked = computed(() => player.isSongFavorite(selected.value));
const press = useLongPress<Song>((song, el) => {
  if (saving.value) return;
  anchor.value = el.closest<HTMLElement>('.song') || el;
  selected.value = song;
});
function close() {
  selected.value = undefined;
  anchor.value = undefined;
  confirming.value = false;
}
function tap(event:MouseEvent, song:Song, index:number) {
  if (!press.skip(event)) emit('select',song,index);
}
const checked = shallowRef<Song>();
let reset:ReturnType<typeof setTimeout> | undefined;
function next(song:Song) {
  emit('action');
  close();
  player.addToQueueNext(song, () => {
    checked.value = song;
    clearTimeout(reset);
    reset = setTimeout(() => { checked.value = undefined; },800);
  });
}
onBeforeUnmount(() => clearTimeout(reset));
function addToList(song:Song) {
  emit('action');
  close();
  ui.addToPlaylistSongs = [song];
}
function view(song:Song, kind:SongPage) {
  emit('action');
  close();
  openPage?.(song,kind);
}
function favorite(song:Song) {
  emit('action');
  close();
  // A file ID from another playlist must never be used to remove a favorite.
  void player.toggleFavorite({ ...song, fileId:undefined });
}
async function removeSong() {
  const song = selected.value;
  const list = props.playlist;
  if (!song || !list || saving.value || !canRemove.value) return;
  saving.value = true;
  close();
  try {
    // Newly added tracks may be cached before the cloud assigns a membership ID.
    const uid = accounts.activeAccount?.userid;
    let fileId = song.fileId;
    for (let page = 1; !fileId && page <= 40; page++) {
      const result = await kugouApi.getPlaylistTracksPaged({ listId:list.listId, page, pagesize:200 });
      if (uid !== accounts.activeAccount?.userid) return;
      fileId = result.songs.find(row => sameRecording(row, song))?.fileId;
      if (!result.hasMore || !result.songs.length) break;
    }
    if (!fileId || !await lists.removeSongsFromPlaylist(list,[{ ...song, fileId }])) throw new Error();
    emit('removed',song);
    ui.showToast(list.isFavorite ? '已从我喜欢移出' : '已从本歌单移出');
  } catch { ui.showToast('移出失败，请重试'); }
  finally { saving.value = false; }
}
const limit = ref(80);
watch(() => props.songs, () => {
  press.cancel();
  close();
  limit.value = 80;
});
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
      :class="{ current:queue ? player.currentIndex === windowed.start + i : sameRecording(song,player.currentSong),
        marked:marked === windowed.start + i || selected === song }">
      <button class="track" @click="tap($event, song, windowed.start + i)"
        @pointerdown="!queue && press.down($event, song)" @pointermove="press.move" @pointerup="press.cancel"
        @pointercancel="press.cancel" @lostpointercapture="press.cancel" @contextmenu.prevent>
        <span v-if="numbered" class="num"><span>{{ windowed.start + i + 1 }}</span></span>
        <span v-else class="art"><Icon :icon="music" /><img v-if="song.coverUrl" :key="song.coverUrl" :src="song.coverUrl" loading="lazy" alt="" @error="($event.target as HTMLImageElement).hidden = true"></span>
        <span v-if="queue ? player.currentIndex === windowed.start + i : sameRecording(song,player.currentSong)"
          class="wave" :class="{ playing:player.isPlaying, numbered }" :aria-label="player.isPlaying ? '正在播放' : '已暂停'"><i/><i/><i/></span>
        <span class="description"><b>{{ song.title }}</b><small>{{ song.artist }}{{ song.album ? ' · ' + song.album : '' }}</small></span>
      </button>
      <button v-if="picker" class="order" @click="emit('action'); player.appendToQueue(song)">点歌</button>
      <button v-else-if="queue" aria-label="移出队列" @click="player.removeFromQueue(i)"><Icon :icon="remove" /></button>
      <button v-if="!queue && !compact" :aria-label="picker ? '优先唱' : '下一首播放'" @click="next(song)"><Icon :icon="checked === song ? check : pin" :class="{ checked:checked === song }" /></button>
      <button v-if="!queue" aria-label="加入歌单" @click="addToList(song)"><Icon :icon="add" /></button>
    </div>
    <button v-if="!viewport && !paged && songs.length > limit" class="more" @click="limit += 100">显示更多</button>
    <PhonePopup v-if="selected && !confirming" :anchor="anchor" title="歌曲操作" @close="close">
      <button @click="next(selected)"><Icon :icon="pin"/>下一首播放</button>
      <button v-if="!playlist?.isFavorite && selected.hash" @click="favorite(selected)">
        <Icon :icon="liked ? unlike : heart"/>{{ liked ? '取消喜欢' : '添加到我喜欢' }}
      </button>
      <button @click="addToList(selected)"><Icon :icon="add"/>加入歌单</button>
      <hr>
      <button @click="view(selected,'artist')"><Icon :icon="person"/>查看歌手</button>
      <button @click="view(selected,'album')"><Icon :icon="disc"/>查看专辑</button>
      <template v-if="canRemove">
        <hr>
        <button class="danger" @click="confirming = true"><Icon :icon="trash"/>{{ playlist?.isFavorite ? '从我喜欢移出' : '从本歌单移出' }}</button>
      </template>
    </PhonePopup>
    <PhonePopup v-else-if="selected && confirming" title="移出歌曲" @close="close">
      <p>将《{{ selected.title }}》从「{{ playlist?.isFavorite ? '我喜欢' : playlist?.name }}」移出？</p>
      <footer><button @click="close">取消</button><button class="danger" @click="removeSong">移出</button></footer>
    </PhonePopup>
  </div>
</template>

<style scoped>
.song { position:relative; isolation:isolate; }
.song::before { content:''; position:absolute; inset:2px -7px; border-radius:15px; background:rgba(var(--accent-rgb),.14); z-index:-1; opacity:0; transition:opacity .32s; }
.song.marked::before { opacity:1; transition-duration:.12s; }
.track { position:relative; user-select:none; -webkit-touch-callout:none; }
.track img { pointer-events:none; }
.current .art > svg,.current .num span { visibility:hidden; }
.wave { position:absolute; left:0; top:50%; transform:translateY(-50%); display:flex; justify-content:center; align-items:center; gap:2px; width:46px; height:46px; background:#10122266; border-radius:10px; color:white; }
.wave.numbered { width:28px; color:var(--ink); background:none; }
.wave i { width:3px; height:15px; border-radius:3px; background:currentColor; transform:scaleY(.55); }
.wave i:nth-child(2) { transform:scaleY(1); animation-delay:-.26s; }
.wave i:last-child { transform:scaleY(.72); animation-delay:-.13s; }
@media (prefers-reduced-motion:no-preference) {
  .playing i { animation:levels .48s ease-in-out alternate infinite; }
  @keyframes levels { from { transform:scaleY(.32); } to { transform:scaleY(1); } }
}
.checked { color:var(--ink); }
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
.song > button:not(.track),.more { height:44px; min-width:41px; display:grid; place-items:center; color:var(--text-secondary); font-size:21px; }
button.order, button.more { color:var(--ink); font-size:14px; font-weight:600; }
button.more { width:100%; }
</style>
