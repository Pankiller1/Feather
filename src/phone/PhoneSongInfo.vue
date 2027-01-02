<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { Icon } from '@iconify/vue';
import backIcon from '@iconify/icons-tabler/chevron-left';
import nextIcon from '@iconify/icons-tabler/chevron-right';
import shuffleIcon from '@iconify/icons-tabler/arrows-shuffle';
import { useAccountsStore } from '@/stores/accounts';
import { usePlaylistsStore } from '@/stores/playlists';
import { useUiStore } from '@/stores/ui';
import playIcon from '@iconify/icons-tabler/player-play-filled';
import SongPicture from './SongPicture.vue';
import type { SongArtwork } from './songArtwork';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { usePlayerStore } from '@/stores/player';
import type { AlbumDetail, AlbumSummary, ArtistSummary, Song } from '@/types/music';
import { useDetailPalette } from './detailPalette';
import PhoneSongs from './PhoneSongs.vue';

const props = defineProps<{ kind: 'artist' | 'album'; artwork: SongArtwork }>();
const emit = defineEmits<{ close: []; playing: []; follow:[artist:ArtistSummary]; album: [item: AlbumSummary] }>();
const player = usePlayerStore();
// Keep the selected artist/album stable if the queue advances in the background.
const { song, artists, album: jacket } = props.artwork;
const isArtist = props.kind === 'artist';
type Person = SongArtwork['artists'][number];
const picking = ref(isArtist && artists.length > 1);
const selected = shallowRef(artists[0]);
const artist = computed(() => selected.value?.entry.detail);
const album = shallowRef<AlbumDetail | null>(null);
const songs = shallowRef<Song[]>([]);
const expanded = ref(false);
const loading = ref(false);
const failed = ref(false);
const more = ref(false);
const label = isArtist ? '歌手' : '专辑';
const name = computed(() => isArtist ? artist.value?.name || selected.value?.entry.name : album.value?.name || jacket.name);
const alternative = computed(() => isArtist ? selected.value?.entry.alternative : song.coverUrl);
const image = computed(() => isArtist ? selected.value?.entry.avatar || alternative.value : jacket.image || album.value?.coverUrl);
const scrolled = ref(false);
function showPeople() {
  for (const person of artists) void person.load();
}
const description = computed(() => album.value?.intro);
const subtitle = computed(() => isArtist
  ? [artist.value?.songCount && artist.value.songCount + ' 首歌曲', artist.value?.albumCount && artist.value.albumCount + ' 张专辑']
  : [album.value?.artist || song.artist, album.value?.publishDate, songs.value.length && songs.value.length + ' 首']);
let revision = 0;
let page = 0;
let artistId = '';

const accounts = useAccountsStore();
const lists = usePlaylistsStore();
const ui = useUiStore();
const saving = ref(false);
const saved = computed(() => isArtist ? !!artist.value?.isFollow
  : !!album.value && lists.playlists.some(row => row.collectedAlbumId === album.value!.id));
async function save() {
  if (!accounts.isLoggedIn) { ui.loginModalOpen = true; return; }
  if (saving.value) return;
  saving.value = true;
  try {
    if (isArtist) {
      const person = selected.value?.entry;
      if (!person?.detail) return;
      const uid = accounts.activeAccount?.userid;
      const next = !person.detail.isFollow;
      if (!await kugouApi.setArtistFollow(person.id, next)) throw new Error();
      if (uid !== accounts.activeAccount?.userid) return;
      person.detail = { ...person.detail, isFollow:next };
      emit('follow', person.detail);
    } else if (album.value) {
      await lists.toggleAlbum(album.value);
    }
  } catch { ui.showToast('操作失败，请稍后重试'); }
  finally { saving.value = false; }
}

const category = ref<'hot' | 'new'>('hot');
const albums = shallowRef<AlbumSummary[]>([]);
const expandedAlbums = ref(false);
const pendingAlbums = ref(false);
const albumError = ref(false);
const moreAlbums = ref(false);
let albumPage = 0;
let albumRevision = 0;
async function loadAlbums(id:string, reset = false) {
  const token = ++albumRevision;
  if (reset) {
    albumPage = 0;
    albums.value = [];
    expandedAlbums.value = moreAlbums.value = false;
  }
  pendingAlbums.value = true;
  albumError.value = false;
  try {
    const result = await kugouApi.getArtistAlbums(id, albumPage + 1);
    if (token !== albumRevision) return;
    const unique = new Map([...albums.value, ...result.albums].map(a => [a.id, a]));
    moreAlbums.value = result.hasMore && unique.size > albums.value.length;
    albums.value = [...unique.values()];
    albumPage++;
  } catch {
    if (token === albumRevision) albumError.value = true;
  } finally {
    if (token === albumRevision) pendingAlbums.value = false;
  }
}
function selectCategory(value:'hot' | 'new') {
  if (category.value === value) return;
  category.value = value;
  void load();
}

const scrollY = ref(0);
const stretch = ref(0);
let startY: number | undefined;
function scroll(e:Event) {
  scrollY.value = Math.max(0,(e.currentTarget as HTMLElement).scrollTop);
  scrolled.value = scrollY.value > 160;
}
function touchStart(e:TouchEvent) {
  startY = isArtist && !scrollY.value ? e.touches[0]?.clientY : undefined;
}
function touchMove(e:TouchEvent) {
  if (startY == null || !e.touches.length || scrollY.value) return;
  stretch.value = Math.min(.22, Math.max(0, e.touches[0].clientY - startY) / 760);
}

function back() {
  if (expandedAlbums.value) { expandedAlbums.value = false; return true; }
  if (picking.value || !isArtist || artists.length < 2) return false;
  revision++;
  picking.value = true;
  showPeople();
  return true;
}
const palette = useDetailPalette(() => picking.value ? undefined : image.value);
defineExpose({ back, picking, palette });

async function load(append = false) {
  const token = append ? revision : ++revision;
  failed.value = false;
  loading.value = true;
  if (!append) {
    page = 0;
    more.value = expanded.value = false;
    songs.value = [];
  }
  try {
    if (!isArtist) {
      const resolved = await props.artwork.resolve();
      if (!resolved || token !== revision) return;
      const result = await kugouApi.getAlbumDetail(resolved.albumId);
      if (token !== revision) return;
      album.value = result;
      if (!jacket.image && result?.coverUrl) jacket.image = result.coverUrl;
      songs.value = result?.songs || [];
      return;
    }
    if (!append) {
      const target = selected.value;
      if (!target) return;
      if (!target.entry.id) await target.load();
      else void target.load();
      if (token !== revision || !target.entry.id) return;
      if (artistId !== target.entry.id) {
        artistId = target.entry.id;
        void loadAlbums(artistId, true);
      }
    }
    const result = await kugouApi.getArtistSongs(artistId, category.value, page + 1);
    if (token !== revision) return;
    const unique = new Map([...songs.value, ...result.songs].map(track => [track.id, track]));
    more.value = result.hasMore && unique.size > songs.value.length;
    songs.value = [...unique.values()];
    page++;
  } catch {
    if (token === revision) failed.value = true;
  } finally {
    if (token === revision) loading.value = false;
  }
}

function choose(person: Person) {
  scrolled.value = false;
  scrollY.value = stretch.value = 0;
  category.value = 'hot';
  artistId = '';
  albumRevision++;
  albums.value = [];
  albumError.value = pendingAlbums.value = false;
  selected.value = person;
  picking.value = false;
  void load();
}
function play(index?: number, mode?: 'shuffle' | 'sequence') {
  void player.playQueue(songs.value, index, mode);
  emit('playing');
  emit('close');
}
if (picking.value) showPeople();
else void load();
onBeforeUnmount(() => { albumRevision++; revision++; });
</script>

<template>
  <section class="song-info" :style="palette?.style" role="dialog" aria-modal="true" :aria-label="label">
    <header v-if="picking">
      <button aria-label="返回" @click="emit('close')"><Icon :icon="backIcon" /></button>
      <h1>选择歌手</h1>
    </header>
    <div v-if="picking" class="body picker">
      <button v-for="person in artists" :key="person.entry.name + person.entry.id" @click="choose(person)">
        <SongPicture :image="person.entry.avatar" :alternative="person.entry.alternative"
          :name="person.entry.name" @missing="person.lookup()" />
        <b>{{ person.entry.name }}</b><Icon :icon="nextIcon" />
      </button>
    </div>
    <template v-else>
      <header class="floating" :class="{ scrolled }">
        <button aria-label="返回" @click="back() || emit('close')"><Icon :icon="backIcon" /></button>
        <h1>{{ name || label }}</h1>
      </header>
      <div class="body detail-scroll" @scroll.passive="scroll" @touchstart.passive="touchStart" @touchmove.passive="touchMove"
        @touchend.passive="stretch = 0" @touchcancel.passive="stretch = 0">
        <div class="hero" :class="{ portrait:isArtist, stretching:stretch > 0 }"
          :style="{ '--shift':Math.min(138, scrollY * .3) + 'px', '--zoom':1 + stretch }">
          <SongPicture :image="image" :alternative="alternative" :name="name" @missing="isArtist && selected?.lookup()" />
        </div>
        <div class="intro">
          <div class="headline">
            <div>
              <h2>{{ name || '未知' + label }}</h2>
              <small v-if="subtitle.some(Boolean)" class="summary">
                <span v-for="(part,i) in subtitle.filter(Boolean)" :key="i">{{ part }}</span>
              </small>
            </div>
            <button class="save" :disabled="saving || !(isArtist ? artist : album)" :aria-pressed="saved" @click="save">
              {{ isArtist ? saved ? '已关注' : '＋ 关注' : saved ? '已收藏' : '收藏专辑' }}
            </button>
          </div>
          <button v-if="description" class="bio" :class="{ expanded }" :aria-expanded="expanded" @click="expanded = !expanded">
            <span>{{ description }}</span>
          </button>
        </div>
        <section v-if="isArtist && (albums.length || pendingAlbums || albumError)">
          <div class="headline">
            <h3>{{ expandedAlbums ? '全部专辑' : '最新专辑' }}</h3>
            <button v-if="albums.length > 5 || moreAlbums" class="expand" @click="expandedAlbums = !expandedAlbums">
              {{ expandedAlbums ? '收起' : '查看全部' }}<Icon :icon="nextIcon" />
            </button>
          </div>
          <div class="albums" :class="{ grid:expandedAlbums }">
            <button v-for="a in expandedAlbums ? albums : albums.slice(0,5)" :key="a.id" @click="emit('album', a)">
              <SongPicture :image="a.coverUrl" :name="a.name" />
              <b>{{ a.name }}</b><small>{{ a.publishDate?.slice(0,4) }}</small>
            </button>
          </div>
          <p v-if="pendingAlbums" class="phone-note">正在加载专辑…</p>
          <button v-else-if="albumError || (expandedAlbums && moreAlbums)" class="phone-note" @click="loadAlbums(artistId)">
            {{ albumError ? '专辑加载失败，点击重试' : '加载更多专辑' }}
          </button>
        </section>
        <h3 v-if="isArtist" class="tabs">
          <button :aria-pressed="category === 'hot'" @click="selectCategory('hot')">热门歌曲</button>
          <button :aria-pressed="category === 'new'" @click="selectCategory('new')">最新歌曲</button>
        </h3>
        <h3 v-else>专辑曲目</h3>
        <div v-if="songs.length" class="play-options">
          <button @click="play(0,'sequence')"><Icon :icon="playIcon" />{{ isArtist ? '播放列表' : '播放全部' }}</button>
          <button @click="play(undefined,'shuffle')"><Icon :icon="shuffleIcon" />随机播放</button>
        </div>
        <PhoneSongs v-if="songs.length" :songs="songs" :numbered="!isArtist" :paged="isArtist" @select="(_,index) => play(index)" />
        <p v-if="loading" class="phone-note">正在加载…</p>
        <button v-else-if="failed || !songs.length" class="phone-note" @click="load(!!songs.length)">
          {{ failed ? '加载失败' : '暂无可用曲目' }}，点击重试
        </button>
        <button v-else-if="more" class="phone-note" @click="load(true)">加载更多</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.song-info { position:absolute; inset:0; z-index:6; background:var(--bg-canvas); color:var(--text-primary); transition:background-color .34s,color .24s; display:flex; flex-direction:column; padding-bottom:var(--safe-bottom); }
header { position:relative; padding:calc(var(--safe-top) + 8px) 12px 8px; }
header button { position:absolute; width:44px; height:44px; display:grid; place-items:center; font-size:24px; }
h1 { pointer-events:none; text-align:center; line-height:44px; font-size:17px; font-weight:600; }
.body { flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; padding:8px var(--edge) 18px; margin:auto; width:min(100%,680px); }
.picker button { display:flex; align-items:center; gap:16px; font-size:17px; min-height:66px; width:100%; }
.picker .picture { width:46px; height:46px; border-radius:50%; }
.picker svg:last-child { margin-left:auto; color:var(--text-secondary); }
.floating { position:absolute; inset:0 0 auto; color:#fff; z-index:2; background:linear-gradient(#090b133b,transparent); }
.floating button { border-radius:50%; display:grid; place-items:center; background:#17172252; color:#fff; backdrop-filter:blur(16px); box-shadow:inset 0 0 0 1px #ffffff30; }
.floating h1 { padding:0 56px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; opacity:0; transition:opacity .25s; }
.floating.scrolled { backdrop-filter:blur(22px); background:#11131b94; }
.floating.scrolled h1 { opacity:1; }
.detail-scroll { width:min(100%,680px); padding-top:0; }
.hero { position:relative; overflow:hidden; margin:0 calc(-1 * var(--edge)); }
.hero .picture { width:100%; aspect-ratio:1; font-size:80px; }
.hero.portrait .picture { height:clamp(220px,51vh,125vw); aspect-ratio:auto; --picture-position:50% 30%; }
.hero::after { content:''; position:absolute; inset:0; background:linear-gradient(#090b134d,transparent 25%,transparent 83%,var(--bg-canvas)); }
.portrait::after { background:linear-gradient(#090b1357,transparent 26%,transparent 65%,var(--bg-canvas)); }
.intro { position:relative; margin-top:6px; padding-bottom:12px; }
.portrait + .intro { margin-top:-20px; }
.headline { display:flex; align-items:center; justify-content:space-between; gap:16px; }
.headline > div { min-width:0; }
.save,.play-options button { flex:none; background:var(--accent); color:var(--accent-fg); border-radius:23px; padding:0 16px; min-height:44px; font-weight:600; font-size:15px; }
.save[aria-pressed=true],.play-options button+button { color:var(--ink); background:var(--bg-subtle); }
.play-options,.tabs,.expand,.play-options button { display:flex; gap:10px; align-items:center; }
.play-options { margin:10px 0; }
.play-options button { flex:1; justify-content:center; padding:0 4px; }
.play-options svg { font-size:18px; }
.tabs button,.expand { min-height:44px; }
.tabs { gap:20px; }
.tabs button[aria-pressed=false],.expand { color:var(--text-secondary); font-size:15px; }
.expand { gap:2px; }
.albums { display:flex; gap:14px; overflow-x:auto; padding:8px 0; }
.albums button { flex:0 0 34%; min-width:0; text-align:left; }
.albums.grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); }
.albums .picture { width:100%; aspect-ratio:1; border-radius:12px; }
.albums b { display:block; margin-top:7px; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.albums small { margin:0; font-size:12px; }
@media (orientation:portrait) and (prefers-reduced-motion:no-preference) {
  .portrait .picture { translate:0 var(--shift); transform:scale(var(--zoom)); transform-origin:center 30%; transition:transform .4s cubic-bezier(.2,.8,.2,1); }
  .portrait.stretching .picture { transition:none; }
  :global(.phone.reduce .portrait .picture) { translate:none; transform:none; }
}
h2 { font-size:clamp(26px,7.5vw,38px); line-height:1.2; font-weight:720; overflow-wrap:anywhere; letter-spacing:-.025em; }
small,.bio { display:block; text-align:left; color:var(--text-secondary); font-size:14px; margin-top:8px; line-height:1.55; }
.summary { display:flex; flex-wrap:wrap; column-gap:6px; }
.summary span { overflow-wrap:anywhere; }
.summary span+span::before { content:'· '; }
.bio { width:100%; padding:3px 0; white-space:pre-line; }
.bio:not(.expanded) span { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
h3 { margin:12px 0 6px; font-size:19px; font-weight:650; }
@media (orientation:landscape) {
  .detail-scroll { max-width:unset; width:100%; padding:calc(var(--safe-top) + 68px) 4vw 16px 46vw; }
  .hero { position:fixed; left:3vw; top:50%; transform:translateY(-50%); margin:0; width:min(39vw,82vh); border-radius:20px; overflow:hidden; }
  .hero.portrait .picture { height:min(39vw,82vh); }
  .portrait + .intro { margin-top:0; }
}
</style>
