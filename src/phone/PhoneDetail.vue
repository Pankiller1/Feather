<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { Icon } from '@iconify/vue';
import PhoneChoice from './PhoneChoice.vue';
import PhoneLetterIndex from './PhoneLetterIndex.vue';
import { orderedTracks, phoneSortMode, playlistBaseOrder, selectSort, sortOptions, type SortChoice } from './playlistSort';
import { ROW_HEIGHT } from './queue';
import left from '@iconify/icons-tabler/chevron-left';
import PhonePullRefresh from './PhonePullRefresh.vue';
import play from '@iconify/icons-tabler/player-play-filled';
import shuffle from '@iconify/icons-tabler/arrows-shuffle';
import add from '@iconify/icons-tabler/plus';
import check from '@iconify/icons-tabler/check';
import heart from '@iconify/icons-tabler/heart-filled';
import PlaylistCover from '@/components/PlaylistCover.vue';
import { loadFullPlaylistWithSnapshot } from '@/services/playback/fullTrackLoader';
import { shouldSyncPlaylistSnapshot } from '@/services/playback/playlistSnapshotCache';
import { getPlaylistCacheKey } from '@/services/playback/playlistCoverResolver';
import { useDetailPalette } from './detailPalette';
import { useAccountsStore } from '@/stores/accounts';
import { usePlaylistsStore } from '@/stores/playlists';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import type { PlaylistSummary, Song } from '@/types/music';
import { useDiscoveryStore } from './discovery';
import PhoneSongs from './PhoneSongs.vue';

const props = defineProps<{ playlist: PlaylistSummary | 'daily' }>();
defineEmits<{ close: [] }>();
const accounts = useAccountsStore();
const lists = usePlaylistsStore();
const player = usePlayerStore();
const ui = useUiStore();
const discovery = useDiscoveryStore();
const list = computed(() => {
  const value = props.playlist;
  if (value === 'daily') return null;
  return value.listId ? lists.findById(value.id) ?? value : value;
});
const title = computed(() => list.value ? list.value.isFavorite ? '我喜欢的音乐' : list.value.name : '每日推荐');
const creator = computed(() => list.value ? list.value.creator : discovery.date.toLocaleDateString('zh-CN', { month:'long', day:'numeric' }));
const items = shallowRef<Song[]>([]);
const sortKey = 'feather.phone.playlistOrder';
const sort = ref(phoneSortMode(localStorage.getItem(sortKey)));
function changeSort(value:SortChoice) {
  sort.value = selectSort(sort.value,value);
  localStorage.setItem(sortKey,sort.value.field + ':' + sort.value.direction);
}
const base = computed(() => playlistBaseOrder(items.value, !!(list.value?.isSystem ?? list.value?.isFavorite)));
const indexed = computed(() => orderedTracks(base.value,sort.value));
const tracks = computed(() => list.value ? indexed.value.songs : discovery.daily.rows);
const cover = computed(() => list.value?.coverUrl || (list.value ? items.value : tracks.value)[0]?.coverUrl || '');
const palette = useDetailPalette(() => cover.value, list.value?.isFavorite);
defineExpose({ palette });
const fetching = ref(false);
const loadError = ref(false);
const loading = computed(() => list.value ? fetching.value : discovery.daily.pending);
const failed = computed(() => list.value ? loadError.value : discovery.daily.failed);
const total = ref(0);
const count = computed(() => list.value ? total.value : tracks.value.length);
const expanded = ref(false);
const collapsed = ref(false);
const art = ref<HTMLElement>();
const saving = ref(false);
const collected = computed(() => !!list.value && !!lists.isCollected(list.value.globalCollectionId));

let request: AbortController | undefined;
async function load(force = false) {
  if (!list.value) return discovery.daily.load();
  const target = { ...list.value };
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  fetching.value = true;
  loadError.value = false;
  total.value = target.trackCount;
  try {
    const result = await loadFullPlaylistWithSnapshot(target, {
      signal, forceRefresh: force, deps:{
        readSortPref:async () => 'default' as const,
        shouldSync:(snap,meta) => shouldSyncPlaylistSnapshot(snap,meta)
          || (!!target.listId && target.isOwner !== false && !snap?.orderChecked),
      },
      onUpdate: update => {
        if (signal.aborted) return;
        items.value = update.songs;
        total.value = update.total;
      },
      onFavoritesSynced: (id, songs, gid) => { if (!signal.aborted) void player.syncFavoritesFromPlaylist(id, songs, gid); },
    });
    if (signal.aborted) return;
    items.value = result.songs;
    total.value = result.total;
    if (target.listId && !result.fromCache && result.songs.length === result.total && result.total !== target.trackCount) {
      void lists.fetchPlaylists(true);
    }
    loadError.value = !result.songs.length && (result.total > 0 || target.isOwner === false);
  } catch {
    if (!signal.aborted) loadError.value = true;
  } finally {
    if (!signal.aborted) fetching.value = false;
  }
}
if (list.value) void load();
watch([() => lists.playlistMutationSeq, () => list.value?.trackCount, () => list.value?.totalVer],
  () => { if (list.value?.listId) void load(); });
onBeforeUnmount(() => request?.abort());

async function collect() {
  if (saving.value || !list.value || collected.value) return;
  if (!accounts.isLoggedIn) { ui.loginModalOpen = true; return; }
  saving.value = true;
  try {
    if (await lists.collectPlaylist(list.value)) ui.showToast('已收藏到「我的」');
  } catch { ui.showToast('收藏失败，请重试'); }
  finally { saving.value = false; }
}
const scroller = ref<InstanceType<typeof PhonePullRefresh>>();
const page = computed(() => scroller.value?.page);
const header = ref<HTMLElement>();
const songList = ref<HTMLElement>();
const viewport = shallowRef({ top:0, height:800 });
// Ignore the temporary pull translation when calculating virtual row positions.
function songListTop() {
  return (scroller.value?.content?.offsetTop ?? 0) + (songList.value?.offsetTop ?? 0);
}
function scroll() {
  if (!page.value || !songList.value) return;
  const el = page.value;
  collapsed.value = el.scrollTop > (art.value?.offsetHeight || 180);
  viewport.value = { top:el.scrollTop - songListTop(), height:el.clientHeight };
}
function jump(index:number) {
  if (!page.value || !songList.value || !header.value) return;
  page.value.scrollTop = songListTop() + index * ROW_HEIGHT - header.value.offsetHeight;
  scroll();
}
let observer:ResizeObserver | undefined;
onMounted(() => {
  observer = new ResizeObserver(scroll);
  observer.observe(page.value!);
  observer.observe(songList.value!);
  scroll();
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <section class="detail" :style="palette?.style">
    <PhonePullRefresh ref="scroller" :refresh="() => load(true)" :disabled="loading"
      :class="{ indexed:indexed.groups.length }" @scroll="scroll">
      <div class="intro">
        <div ref="art" class="cover" data-list-cover :class="{ favorite:list?.isFavorite }">
          <Icon v-if="list?.isFavorite" :icon="heart" />
          <PlaylistCover v-else-if="list" :playlist-key="getPlaylistCacheKey(list)" :cover-url="cover" />
          <img v-else-if="cover" :src="cover" alt="" />
          <span v-else>{{ discovery.date.getDate() }}</span>
        </div>
        <h1>{{ title }}</h1>
        <p>{{ creator }}{{ creator && count ? ' · ' : '' }}{{ count ? count + ' 首' : '' }}</p>
        <button v-if="list?.description?.trim()" class="description" :class="{ expanded }" :aria-expanded="expanded" @click="expanded = !expanded">
          <span>{{ list.description }}</span>
        </button>
      </div>
      <div class="actions">
        <button class="primary" :disabled="!tracks.length" @click="player.playQueue(tracks, 0, 'sequence')"><Icon :icon="play" />播放全部</button>
        <button :disabled="!tracks.length" @click="player.playQueue(tracks, undefined, 'shuffle')"><Icon :icon="shuffle" />随机</button>
        <button v-if="list?.isOwner === false && list.globalCollectionId && !list.isFavorite" :disabled="saving || collected" @click="collect">
          <Icon :icon="collected ? check : add" />{{ collected ? '已收藏' : '收藏' }}
        </button>
      </div>
      <div ref="songList">
        <PhoneSongs :songs="tracks" :viewport="list ? viewport : undefined" @select="(_, index) => player.playQueue(tracks, index)" />
      </div>
      <button v-if="failed" class="phone-note" @click="load(true)">加载失败，点击重试</button>
      <p v-else-if="loading || !tracks.length" class="phone-note">{{ loading ? '正在加载…' : '歌单里还没有歌曲' }}</p>
    </PhonePullRefresh>
    <PhoneLetterIndex v-if="list && indexed.groups.length" :groups="indexed.groups" @jump="jump" />
    <header ref="header" :class="{ collapsed, daily:!list }">
      <button aria-label="返回" @click="$emit('close')"><Icon :icon="left" /></button>
      <div>
        <img v-if="cover && !list?.isFavorite" :src="cover" alt="" />
        <b>{{ title }}</b>
      </div>
      <PhoneChoice v-if="list" title="歌单排序" :options="sortOptions" :model-value="sort.field"
        :direction="sort.direction" @update:model-value="changeSort" />
    </header>
  </section>
</template>

<style scoped>
.detail { position:absolute; inset:0; background:var(--bg-canvas); color:var(--text-primary); transition:background-color .34s,color .24s; }
.phone-page { --page-start:62px; }
.indexed .actions,.indexed .songs { margin-right:max(4px,calc(31px - var(--edge))); }
.indexed .intro { padding-inline:max(4px,calc(31px - var(--edge))); }
.phone[inert] .index-position { visibility:hidden; }
.intro { position:relative; text-align:center; }
.cover { position:relative; margin:0 auto 21px; width:min(51vw,235px,43vh); aspect-ratio:1; border-radius:20px; overflow:hidden; box-shadow:0 12px 30px #10102226; display:grid; place-items:center; background:var(--bg-canvas); font-size:62px; }
.cover > * { grid-area:1/1; min-height:0; min-width:0; }
.cover img { width:100%; height:100%; object-fit:cover; }
.cover.favorite { background:linear-gradient(145deg,#ffac91,#f74765 65%,#dc2b68); color:white; font-size:80px; }
h1 { position:relative; font-size:22px; font-weight:700; line-height:1.32; letter-spacing:-.6px; text-wrap:balance; }
p,.description { color:var(--text-secondary); font-size:14px; margin-top:8px; }
.description { position:relative; width:100%; white-space:pre-line; line-height:1.55; }
.description:not(.expanded) span { white-space:normal; max-height:3.1em; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
.actions,header,header div,.actions button { display:flex; align-items:center; justify-content:center; }
.actions { gap:8px; margin:20px 0 14px; }
.actions button { white-space:nowrap; flex:1; background:var(--bg-subtle); border-radius:24px; gap:5px; height:44px; font-size:14px; font-weight:580; }
.actions svg { font-size:17px; }
.actions .primary { background:var(--accent); color:var(--accent-fg); flex:1.4; }
button:disabled { opacity:.6; }
header { position:absolute; inset:0 0 auto; padding:calc(var(--safe-top) + 5px) 12px 6px; transition:background .16s; }
header button { flex:none; width:44px; height:44px; display:grid; place-items:center; font-size:21px; }
header button:first-child { font-size:25px; }
header div { opacity:0; flex:1; min-width:0; gap:9px; transform:translateY(9px); transition:opacity .22s,transform .28s; }
header.daily div { padding-right:44px; }
header img { width:32px; height:32px; object-fit:cover; border-radius:8px; }
header b { font-size:16px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.collapsed { background:var(--bg-canvas); box-shadow:0 1px var(--hairline); }
.collapsed div { transform:none; opacity:1; }
</style>
