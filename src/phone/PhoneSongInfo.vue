<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { Icon } from '@iconify/vue';
import backIcon from '@iconify/icons-tabler/chevron-left';
import nextIcon from '@iconify/icons-tabler/chevron-right';
import artistIcon from '@iconify/icons-tabler/user';
import disc from '@iconify/icons-tabler/disc';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { extractArtistRefsFromSong, resolveAlbumFromSong } from '@/services/playback/artistNavigation';
import { usePlayerStore } from '@/stores/player';
import type { AlbumDetail, ArtistDetail, Song, SongArtistRef } from '@/types/music';
import { useDetailPalette } from './detailPalette';
import PhoneSongs from './PhoneSongs.vue';

const props = defineProps<{ kind: 'artist' | 'album'; song: Song }>();
const emit = defineEmits<{ close: [] }>();
const player = usePlayerStore();
// Keep the selected artist/album stable if the queue advances in the background.
const song = props.song;
const isArtist = props.kind === 'artist';
const artists = extractArtistRefsFromSong(song);
const picking = ref(isArtist && artists.length > 1);
const selected = shallowRef(artists[0]);
const artist = shallowRef<ArtistDetail | null>(null);
const album = shallowRef<AlbumDetail | null>(null);
const songs = shallowRef<Song[]>([]);
const expanded = ref(false);
const loading = ref(false);
const failed = ref(false);
const more = ref(false);
const label = isArtist ? '歌手' : '专辑';
const name = computed(() => isArtist ? artist.value?.name || selected.value?.name : album.value?.name || song.album);
const image = computed(() => isArtist ? artist.value?.avatar : album.value?.coverUrl || song.coverUrl);
const description = computed(() => isArtist ? artist.value?.longIntro || artist.value?.intro : album.value?.intro);
const subtitle = computed(() => isArtist
  ? [artist.value?.songCount && artist.value.songCount + ' 首歌曲', artist.value?.albumCount && artist.value.albumCount + ' 张专辑']
  : [album.value?.artist || song.artist, album.value?.publishDate, songs.value.length && songs.value.length + ' 首']);
let revision = 0;
let page = 0;
let artistId = '';

function back() {
  if (picking.value || !isArtist || artists.length < 2) return false;
  revision++;
  picking.value = true;
  return true;
}
const palette = useDetailPalette(() => picking.value ? undefined : image.value);
defineExpose({ back, palette });

async function load(append = false) {
  const token = append ? revision : ++revision;
  failed.value = false;
  loading.value = true;
  if (!append) {
    page = 0;
    more.value = expanded.value = false;
    artist.value = null;
    songs.value = [];
  }
  try {
    if (!isArtist) {
      const resolved = await resolveAlbumFromSong(song);
      if (!resolved || token !== revision) return;
      const result = await kugouApi.getAlbumDetail(resolved.albumId);
      if (token !== revision) return;
      album.value = result;
      songs.value = result?.songs || [];
      return;
    }
    if (!append) {
      const target = selected.value;
      if (!target) return;
      const id = target.id?.trim();
      const resolvedId = id && id !== '0' ? id : (await kugouApi.resolveArtistByName(target.name))?.id;
      if (token !== revision || !resolvedId) return;
      artistId = resolvedId;
      void kugouApi.getArtistDetail(artistId).then(detail => {
        if (token === revision) artist.value = detail;
      }).catch(() => {});
    }
    const result = await kugouApi.getArtistSongs(artistId, 'hot', page + 1);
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

function choose(person: SongArtistRef) {
  selected.value = person;
  picking.value = false;
  void load();
}
function play(index: number) {
  void player.playQueue(songs.value, index);
  emit('close');
}
if (!picking.value) void load();
onBeforeUnmount(() => { revision++; });
</script>

<template>
  <section class="song-info" :style="palette?.style" role="dialog" aria-modal="true" :aria-label="label">
    <header>
      <button aria-label="返回" @click="back() || emit('close')"><Icon :icon="backIcon" /></button>
      <h1>{{ picking ? '选择歌手' : label }}</h1>
    </header>
    <div v-if="picking" class="body picker">
      <button v-for="person in artists" :key="person.id + person.name" @click="choose(person)">
        <Icon :icon="artistIcon" /><b>{{ person.name }}</b><Icon :icon="nextIcon" />
      </button>
    </div>
    <div v-else class="body">
      <div class="intro">
        <div class="picture" :class="{ round:isArtist }">
          <Icon :icon="isArtist ? artistIcon : disc" />
          <img v-if="image" :key="image" :src="image" alt="" @error="($event.target as HTMLImageElement).hidden = true" />
        </div>
        <h2>{{ name || '未知' + label }}</h2>
        <small>{{ subtitle.filter(Boolean).join(' · ') }}</small>
        <button v-if="description" :class="{ expanded }" :aria-expanded="expanded" @click="expanded = !expanded">
          <span>{{ description }}</span>
        </button>
      </div>
      <template v-if="songs.length">
        <h3>{{ isArtist ? '热门歌曲' : '专辑曲目' }}</h3>
        <PhoneSongs :songs="songs" :paged="isArtist" @select="(_,index) => play(index)" />
      </template>
      <p v-if="loading" class="phone-note">正在加载…</p>
      <button v-else-if="failed || !songs.length" class="phone-note" @click="load(!!songs.length)">
        {{ failed ? '加载失败' : '暂无可用曲目' }}，点击重试
      </button>
      <button v-else-if="more" class="phone-note" @click="load(true)">加载更多</button>
    </div>
  </section>
</template>

<style scoped>
.song-info { position:absolute; inset:0; z-index:6; background:var(--bg-canvas); color:var(--text-primary); transition:background-color .34s,color .24s; display:flex; flex-direction:column; padding-bottom:var(--safe-bottom); }
header { position:relative; padding:calc(var(--safe-top) + 8px) 12px 8px; }
header button { position:absolute; width:44px; height:44px; display:grid; place-items:center; font-size:24px; }
h1 { text-align:center; line-height:44px; font-size:17px; font-weight:600; }
.body { flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; padding:8px var(--edge) 18px; margin:auto; width:min(100%,680px); }
.picker button { display:flex; align-items:center; gap:16px; font-size:17px; min-height:66px; width:100%; }
.picker svg:first-child { width:42px; height:42px; padding:10px; border-radius:50%; background:var(--bg-subtle); color:var(--ink); }
.picker svg:last-child { margin-left:auto; color:var(--text-secondary); }
.intro { text-align:center; padding:4px 0 14px; }
.picture { display:grid; place-items:center; width:min(47vw,220px,36vh); aspect-ratio:1; background:var(--bg-subtle); font-size:46px; color:var(--text-secondary); border-radius:20px; overflow:hidden; position:relative; margin:0 auto 18px; box-shadow:0 10px 25px #1010221c; }
.picture.round { border-radius:50%; width:min(38vw,176px,32vh); }
.picture img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
h2 { font-size:23px; line-height:1.25; font-weight:680; }
small,.intro button { display:block; color:var(--text-secondary); font-size:14px; margin:9px auto 0; line-height:1.52; }
.intro button:not(.expanded) span { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
h3 { margin:14px 0 6px; font-size:19px; font-weight:650; }
</style>
