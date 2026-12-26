<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconPlus from '@iconify/icons-tabler/plus';
import iconBack from '@iconify/icons-tabler/chevron-left';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconShuffle from '@iconify/icons-tabler/arrows-shuffle';
import iconEdit from '@iconify/icons-tabler/edit';
import iconTrash from '@iconify/icons-tabler/trash';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';
import { usePlaylistsStore } from '@/stores/playlists';
import { useStatsStore } from '@/stores/stats';
import { useUiStore } from '@/stores/ui';
import type { Song } from '@/types/music';
import { formatLocalMonth } from '@/utils/date';
import { shiftMonthKey } from '@/utils/monthlyReport';
import { getPlaylistCacheKey } from '@/services/playback/playlistCoverResolver';
import { readPlaylistSnapshot } from '@/services/playback/playlistSnapshotCache';
import { useDesktopStore } from '../desktopState';
import { useDesktopLocalLibraryStore } from '../desktopLocalLibraryStore';
import { localTrackToSong } from '../localAudioHelper';
import { useDesktopText } from '../desktopText';
import { useDesktopMixesStore, type SavedMix } from '../desktopMixesStore';
import { collectMixCandidates, mixPresets, resolveMix, type MixPreset, type MixRecipe } from '../smartMixes';
import DesktopMixArt from '../components/DesktopMixArt.vue';
import DesktopMixEditor from '../components/DesktopMixEditor.vue';
import DesktopSongTable from '../DesktopSongTable.vue';

const { t } = useI18n();
const tr = useDesktopText();
const route = useRoute();
const router = useRouter();
const mixes = useDesktopMixesStore();
const player = usePlayerStore();
const stats = useStatsStore();
const local = useDesktopLocalLibraryStore();
const playlists = usePlaylistsStore();
const desktop = useDesktopStore();
const ui = useUiStore();
const scroll = ref<HTMLElement>();
const search = ref<HTMLInputElement>();
const keyword = ref('');
const now = ref(new Date());
const favorites = shallowRef<Song[]>([]);
const editor = shallowRef<{ edit?: SavedMix; template?: MixRecipe }>();
const confirming = ref(false);

const heading = computed(() => tr('智能歌单', '智慧型播放列表', 'Smart Playlists'));
const presetText = computed(() => ({
  repeat: [tr('最近上瘾','最近上癮','On Repeat'), tr('近 7 天听得最多的 30 首','近 7 天聽得最多的 30 首','Most played in the last 7 days')],
  rediscover: [tr('遗忘的喜欢','遺忘的喜歡','Old Favorites'), tr('90 天没听的红心歌曲','90 天沒聽的喜愛歌曲','Favorites you haven’t heard in 90 days')],
  unheard: [tr('尚未聆听','尚未聆聽','Unplayed'), tr('还没有有效播放记录的歌','還沒有有效播放記錄的歌曲','Songs with no counted plays')],
  midnight: [tr('深夜循环','深夜循環','After Hours'), tr('夜里十点到清晨五点的常听曲目','夜裡十點到清晨五點的常聽曲目','Your favorites from 10 pm to 5 am')],
  lossless: [tr('无损精选','無損精選','Lossless Favorites'), tr('喜欢的本地无损音乐','喜歡的本機無損音樂','Liked lossless tracks on this Mac')],
  anniversary: [tr('那年今日','那年今日','A Year Ago'), tr('去年这个月听过的歌','去年這個月聽過的歌曲','What you played this month last year')],
}));

let timer: ReturnType<typeof setInterval>;
onMounted(() => {
  void local.hydrateOnce();
  timer = setInterval(() => { now.value = new Date(); }, 60_000);
});
onUnmounted(() => clearInterval(timer));
watch(() => [playlists.favoritePlaylist, playlists.playlistMutationSeq] as const, async ([fav], _, cleanup) => {
  let cancelled = false;
  cleanup(() => { cancelled = true; });
  favorites.value = [];
  if (!fav) return;
  const snap = await readPlaylistSnapshot(getPlaylistCacheKey(fav));
  if (!cancelled && snap) favorites.value = snap.songs;
}, { immediate: true });
const library = computed(() => local.tracks.map(localTrackToSong));
const anniversaryStats = computed(() => stats.monthly[shiftMonthKey(formatLocalMonth(now.value), -12)]?.songs);
const pool = computed(() => collectMixCandidates({
  library: library.value, favorites: [...favorites.value, ...player.cloudFavoriteSongs, ...player.localFavorites], recent: player.recentPlays,
  listened: stats.listenedTracks, stats: stats.songs, anniversaryStats: anniversaryStats.value, isLiked: player.isSongFavorite, now: now.value,
}));

interface Card {
  id: string;
  name: string;
  detail: string;
  songs: Song[];
  motif: MixPreset | SavedMix['kind'];
  item?: SavedMix;
  template?: MixRecipe;
}
const presets = computed<Card[]>(() => (Object.keys(mixPresets) as MixPreset[]).map(id => ({
  id, motif: id, name: presetText.value[id][0], detail: presetText.value[id][1],
  songs: resolveMix(pool.value, mixPresets[id], now.value), template: mixPresets[id],
})));
const personal = computed<Card[]>(() => mixes.items.map(item => ({
  id: item.id, name: item.name, item, motif: item.kind,
  songs: item.kind === 'smart' ? resolveMix(pool.value, item.recipe, now.value) : item.songs,
  detail: item.kind === 'smart' ? tr('按规则自动更新','依條件自動更新','Automatically updated') :
    tr('保存于 ','儲存於 ','Saved ') + new Date(item.createdAt).toLocaleDateString(),
})));
const current = computed(() => [...presets.value, ...personal.value].find(card => card.id === route.query.id));
const q = computed(() => keyword.value.trim().toLowerCase());
const filtered = computed(() => (current.value?.songs || []).filter(s =>
  !q.value || [s.title,s.album,s.artist].some(text => text?.toLowerCase().includes(q.value))));
const duration = computed(() => Math.round(filtered.value.reduce((n,s) => n + (s.duration || 0), 0) / 60));
const sections = computed(() => [
  { title: tr('为你精选','為你精選','Made for You'), items: presets.value },
  { title: tr('我的歌单','我的播放列表','My Playlists'), items: personal.value },
].map(section => ({ ...section, items: section.items.filter(m => (m.name+' '+m.detail).toLowerCase().includes(q.value)) })));
watch(() => desktop.pageFilterFocusSeq, () => search.value?.focus());
watch(() => route.query.id, () => {
  keyword.value = '';
  confirming.value = false;
  if (scroll.value) scroll.value.scrollTop = 0;
});
watch(() => mixes.loaded, ready => {
  if (!ready) { editor.value = undefined; confirming.value = false; }
});
function open(id?: string) {
  editor.value = undefined;
  void router.push({ path: '/desktop/mixes', query: id ? { id } : {} });
}
async function remove(id: string) {
  try {
    await mixes.remove(id);
    await router.replace('/desktop/mixes');
  } catch {
    ui.showToast(tr('删除失败，请重试','刪除失敗，請重試','Could not delete playlist.'));
  }
}
function play(songs: Song[], shuffle = false) {
  if (!songs.length) return;
  void player.playQueue(songs, shuffle ? Math.floor(Math.random()*songs.length) : 0, shuffle ? 'shuffle' : 'sequence');
}
</script>

<template>
  <div ref="scroll" class="dt-scroll h-full select-none mixes" data-desktop-mixes>
    <div class="dt-stage-container">
      <header class="mix-head">
        <button v-if="current" class="dt-ghost-btn !pl-0" @click="open()"><Icon :icon="iconBack" />{{ heading }}</button>
        <h1 v-else class="dt-apple-title">{{ heading }}</h1>
        <div class="flex flex-wrap gap-2 items-center">
          <input ref="search" v-model="keyword" type="search" :placeholder="current ? t('playlist.searchPlaceholder') : tr('筛选歌单','篩選播放列表','Filter playlists')" />
          <button v-if="!current" class="action" @click="editor = {}">
            <Icon :icon="iconPlus" />{{ tr('新建智能歌单','新增智慧型播放列表','New Smart Playlist') }}
          </button>
        </div>
      </header>
      <template v-if="!current">
        <section v-for="section in sections" v-show="section.items.length" :key="section.title" class="mix-section">
          <h2 class="dt-apple-section-title">{{ section.title }}</h2>
          <div class="shelf">
            <article v-for="card in section.items" :key="card.id" class="mix-card">
              <div class="art">
                <DesktopMixArt :motif="card.motif" :songs="card.item && card.songs" />
                <button v-if="card.songs.length" class="quick" :aria-label="t('desktop.hero.playAll')+' '+card.name" @click="play(card.songs)">
                  <Icon :icon="iconPlay" />
                </button>
              </div>
              <button class="card-link" @click="open(card.id)">{{ card.name }}</button>
              <p>{{ card.detail }}</p>
              <small>{{ t('common.totalSongs',{count: card.songs.length}) }}</small>
            </article>
          </div>
        </section>
        <p v-if="sections.every(section => !section.items.length)" class="note">{{ tr('没有匹配的歌单','沒有相符的播放列表','No matching playlists') }}</p>
        <p class="note">{{ tr('根据这台 Mac 上的播放记录、喜欢和已有曲库自动整理。保存的队列和 Replay 歌单会出现在这里。','根據這台 Mac 上的播放記錄、喜愛和現有曲庫自動整理。儲存的佇列和 Replay 播放列表會顯示在這裡。','Based on this Mac’s listening history, favorites and library. Saved queues and Replay playlists appear here.') }}</p>
      </template>
      <template v-else>
        <div class="mix-hero">
          <DesktopMixArt :motif="current.motif" :songs="current.item && current.songs" />
          <div class="min-w-0">
            <h1 class="dt-apple-title truncate">{{ current.name }}</h1>
            <p>{{ current.detail }} · {{ t('common.totalSongs',{count: filtered.length}) }} <template v-if="duration">· {{ duration }} {{ tr('分钟','分鐘','min') }}</template></p>
            <div class="flex flex-wrap items-center gap-1.5 mt-4">
              <button class="action" :disabled="!filtered.length" @click="play(filtered)"><Icon :icon="iconPlay" />{{ t('desktop.hero.playAll') }}</button>
              <button class="dt-ghost-btn" :disabled="!filtered.length" @click="play(filtered,true)"><Icon :icon="iconShuffle" />{{ tr('随机播放','隨機播放','Shuffle') }}</button>
              <button class="dt-ghost-btn" @click="editor = { edit: current.item, template: current.template }">
                <Icon :icon="iconEdit" />{{ current.item ? tr('编辑','編輯','Edit') : tr('自定规则','自訂規則','Customize') }}
              </button>
              <button v-if="current.item" class="dt-ghost-btn" :title="t('common.delete')" @click="confirming = !confirming"><Icon :icon="iconTrash" /></button>
            </div>
            <div v-if="confirming && current.item" class="flex items-center gap-2 mt-2 text-sm" @keydown.esc.stop="confirming = false">
              {{ tr('删除这个歌单？','刪除此播放列表？','Delete this playlist?') }}
              <button class="dt-ghost-btn" @click="confirming = false">{{ t('common.cancel') }}</button>
              <button class="dt-ghost-btn !text-red-500" @click="remove(current.id)">{{ t('common.delete') }}</button>
            </div>
          </div>
        </div>
        <DesktopSongTable :key="current.id" :songs="filtered" :scroll-container="scroll" :sort-persist-key="'mix.' + current.id"
          :empty-text="q ? t('desktop.table.empty') : tr('暂无符合条件的歌曲，符合条件后会自动加入。','尚無符合條件的歌曲，符合後會自動加入。','Matching songs will appear here automatically.')"
          @play="(_, idx) => player.playQueue(filtered,idx)" />
      </template>
      <DesktopMixEditor v-if="editor" v-bind="editor" :pool="pool" :now="now" @close="editor = undefined" @saved="open" />
    </div>
  </div>
</template>

<style scoped>
.mixes { container: mixes / inline-size; padding: 20px 0 116px; color:var(--text-primary); }
.mix-head,.mix-section,.mix-hero,.note { margin-inline:clamp(18px,3.3cqi,34px); }
.mix-head,.mix-hero { display:flex; gap:14px; align-items:center; }
.mix-head { justify-content:space-between; flex-wrap:wrap; padding-bottom:16px; border-bottom:1px solid var(--hairline); }
.mix-head input { width:clamp(128px,20cqi,210px); height:32px; border:1px solid var(--hairline); background:var(--bg-subtle); font-size:13px; padding:0 12px; border-radius:9px; }
.mix-section { margin-top:24px; }
.shelf { margin-top:14px; display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:22px 16px; }
.mix-card { position:relative; display:flex; flex-direction:column; align-items:start; min-width:0; }
.art { width:100%; position:relative; border-radius:var(--dt-radius-card); overflow:hidden; box-shadow:var(--dt-card-shadow); }
.quick { position:absolute; z-index:1; right:10px; bottom:10px; width:34px; height:34px; border-radius:50%; background:#ffffffe8; display:grid; place-items:center; color:#181822; opacity:0; cursor:pointer; transition:opacity 150ms; }
.mix-card:is(:hover,:focus-within) .quick { opacity:1; }
.card-link { margin:10px 0 0; text-align:left; font-weight:600; font-size:15px; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; cursor:pointer; }
.card-link::after { content:""; position:absolute; inset:0; border-radius:var(--dt-radius-card); }
.card-link:hover { color:var(--accent); }
.mix-card p,.mix-hero p,.note { color:var(--text-secondary); font-size:13px; line-height:1.5; margin-top:4px; }
.mix-card small { color:var(--text-secondary); padding-top:4px; font-size:12px; margin-top:auto; }
.mix-hero { margin-block:22px; gap:24px; }
.mix-hero .mix-art { width:clamp(90px,19cqi,160px); flex-shrink:0; border-radius:var(--dt-radius-card); }
.note { margin-top:26px; padding:16px 0; border-top:1px solid var(--hairline); }
.action { display:inline-flex; align-items:center; gap:6px; padding:0 14px; height:32px; border-radius:9px; font-size:13px; background:var(--accent); color:var(--accent-fg); cursor:pointer; font-weight:600; }
.action:disabled { opacity:.4; cursor:default; }
@container mixes (max-width: 940px) { .shelf { grid-template-columns:repeat(3,minmax(0,1fr)); gap:24px; } }
@container mixes (max-width: 530px) { .shelf { grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; } .mix-hero { gap:12px; } }
</style>
