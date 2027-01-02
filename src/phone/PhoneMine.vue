<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { Icon } from '@iconify/vue';
import gear from '@iconify/icons-tabler/settings-filled';
import heart from '@iconify/icons-tabler/heart-filled';
import { grid, right } from './symbols';
import { useSettingsStore } from '@/stores/settings';
import { kugouApi } from '@/services/kugou/kugouEngine';
import rows from '@iconify/icons-tabler/list';
import plus from '@iconify/icons-tabler/plus';
import PhonePullRefresh from './PhonePullRefresh.vue';
import { useAccountsStore } from '@/stores/accounts';
import { usePlaylistsStore } from '@/stores/playlists';
import { useUiStore } from '@/stores/ui';
import type { ArtistSummary, PlaylistSummary } from '@/types/music';
import PhoneCollections from './PhoneCollections.vue';

import { bannerImage, theme } from '@/desktop/echo/art';
import { useMonthlyReplayStore } from '@/stores/monthlyReplay';

const clock = useMonthlyReplayStore();
const palette = computed(() => theme(clock.current));
const banner = computed(() => bannerImage(clock.current));
const props = defineProps<{ visible:boolean }>();
const emit = defineEmits<{
  open: [list: PlaylistSummary, source: HTMLElement | null];
  album: [list: PlaylistSummary];
  settings: []; echo: []; artist: [artist: ArtistSummary];
}>();
const accounts = useAccountsStore();
const lists = usePlaylistsStore();
const ui = useUiStore();
const me = computed(() => accounts.isLoggedIn ? accounts.activeAccount : null);
const settings = useSettingsStore();
const artists = shallowRef<ArtistSummary[]>([]);
const artistsLoading = ref(false);
const artistsFailed = ref(false);
let loaded = false;
let revision = 0;
async function loadArtists() {
  if (!me.value || !settings.phoneShowArtists || artistsLoading.value) return;
  const ticket = ++revision;
  artistsLoading.value = true;
  artistsFailed.value = false;
  try {
    const result = await kugouApi.getFollowedArtists();
    if (ticket !== revision) return;
    artists.value = result;
    loaded = true;
  } catch {
    if (ticket === revision) artistsFailed.value = true;
  } finally {
    if (ticket === revision) artistsLoading.value = false;
  }
}
watch(() => props.visible && settings.phoneShowArtists && !!me.value, visible => {
  if (visible && !loaded) void loadArtists();
}, { immediate:true });
function follow(artist: ArtistSummary) {
  if (artistsLoading.value) {
    revision++;
    artistsLoading.value = false;
    loaded = false;
    if (props.visible) void loadArtists();
  }
  const other = artists.value.filter(item => item.id !== artist.id);
  artists.value = artist.isFollow ? [artist, ...other] : other;
}
async function refresh() {
  await Promise.all([lists.fetchPlaylists(true), loadArtists()]);
}
const albums = computed(() => lists.playlists.filter(row => row.collectedAlbumId));
const groups = computed(() => [
  { title: '我的歌单', rows: lists.createdPlaylists.filter(row => !row.collectedAlbumId) },
  { title: '收藏的歌单', rows: lists.collectedPlaylists.filter(row => !row.collectedAlbumId) },
]);
const useGrid = ref(localStorage.getItem('feather.phone.playlists') === 'grid');
watch(useGrid, on => localStorage.setItem('feather.phone.playlists', on ? 'grid' : 'list'));
const creating = ref(false);
const saving = ref(false);
const name = ref('');
const field = ref<HTMLInputElement>();
async function showCreate() {
  creating.value = true;
  await nextTick();
  field.value?.focus();
}
async function save() {
  if (saving.value || !name.value.trim()) return;
  saving.value = true;
  try {
    const created = await lists.createPlaylist({ name: name.value.trim() });
    if (created) {
      name.value = '';
      creating.value = false;
      ui.showToast('已创建歌单');
    }
  } catch { ui.showToast('新建歌单失败，请重试'); }
  finally { saving.value = false; }
}
function back() {
  if (!creating.value) return false;
  creating.value = false;
  return true;
}
defineExpose({ back, follow });
</script>

<template>
  <PhonePullRefresh class="mine" :refresh="refresh" :disabled="!me || lists.syncing">
    <header>
      <h1>我的</h1>
      <button class="gear round-tool" aria-label="设置" @click="emit('settings')"><Icon :icon="gear" /></button>
    </header>
    <button class="favorites page-glass welcome echo" :style="{ backgroundColor:palette.bg, color:palette.ink }" @click="emit('echo')">
      <img class="print" :src="banner" alt="" draggable="false" />
      <b>回响卡片</b>
      <Icon :icon="right" />
    </button>
    <PhoneCollections v-if="me && lists.favoritePlaylist" class="favorites page-glass" layout="list"
      :lists="[lists.favoritePlaylist]" @open="(list, el) => emit('open',list,el)" />
    <button v-else class="favorites page-glass welcome" :disabled="!!me && lists.loading"
      @click="me ? lists.fetchPlaylists(true) : ui.loginModalOpen = true">
      <span><Icon :icon="heart" /></span>
      <b>我喜欢的音乐<small>{{ !me ? '登录后同步歌曲和歌单' : lists.loading ? '正在同步…' : '轻点重新同步' }}</small></b>
      <Icon :icon="right" />
    </button>
    <template v-if="me">
      <button v-if="lists.lastSyncError" class="phone-note" @click="lists.fetchPlaylists(true)">歌单同步失败，点击重试</button>
      <div v-for="(group,i) in groups" :key="group.title">
        <div class="section-title">
          {{ group.title }}<small>{{ group.rows.length }}</small>
          <button class="round-tool" v-if="!i" :aria-label="useGrid ? '列表显示' : '网格显示'" @click="useGrid = !useGrid"><Icon :icon="useGrid ? rows : grid" /></button>
          <button class="round-tool" v-if="!i" aria-label="新建歌单" @click="creating ? back() : showCreate()"><Icon :icon="plus" /></button>
        </div>
        <form v-if="!i && creating" @submit.prevent="save">
          <input ref="field" v-model="name" maxlength="40" placeholder="歌单名称" enterkeyhint="done" />
          <button type="button" @click="back">取消</button>
          <button :disabled="saving || !name.trim()">{{ saving ? '创建中' : '创建' }}</button>
        </form>
        <PhoneCollections v-if="group.rows.length" :layout="useGrid ? 'grid' : 'list'" :lists="group.rows" @open="(list,el) => emit('open',list,el)" />
        <p v-else class="empty">{{ lists.loading ? '正在同步…' : i ? '收藏的歌单会显示在这里' : '轻点 ＋ 新建歌单' }}</p>
      </div>
      <template v-if="settings.phoneShowArtists && (artists.length || artistsFailed || artistsLoading)">
        <div class="section-title">喜欢的歌手<small v-if="artists.length">{{ artists.length }}</small></div>
        <div v-if="artists.length" class="artists">
          <button v-for="item in artists" :key="item.id" @click="emit('artist',item)">
            <span>{{ item.name.slice(0,1) }}<img v-if="item.avatar" :src="item.avatar" alt="" loading="lazy"
              @error="($event.target as HTMLImageElement).hidden = true" /></span>
            <b>{{ item.name }}</b>
          </button>
        </div>
        <button v-if="artistsFailed" class="phone-note" @click="loadArtists">歌手同步失败，点击重试</button>
        <p v-else-if="!artists.length" class="phone-note">正在同步歌手…</p>
      </template>
      <template v-if="settings.phoneShowAlbums && albums.length">
        <div class="section-title">收藏的专辑<small>{{ albums.length }}</small></div>
        <PhoneCollections :layout="useGrid ? 'grid' : 'list'" :lists="albums" @open="row => emit('album', row)" />
      </template>
    </template>
  </PhonePullRefresh>
</template>

<style scoped>
.mine { background:radial-gradient(ellipse 95% 36% at 28% 0,rgba(var(--accent-rgb),var(--page-light)),transparent); }
header,.welcome,form { display:flex; align-items:center; }
header { margin-right:-8px; min-height:48px; }
h1 { flex:1; font-weight:720; font-size:28px; letter-spacing:-1px; }
header .gear { font-size:22px; }
.favorites {
  width:100%; min-height:98px; margin:0 0 22px; border-radius:23px; padding:11px 16px 11px 12px;
  --favorite-glow:radial-gradient(ellipse 72% 142% at 0 0,#ff5b7e1c,transparent);
}
.favorites.page-glass { background:var(--favorite-glow),var(--page-material); }
.favorites :deep(.tile),.welcome span { width:64px; height:64px; border-radius:17px; font-size:30px; box-shadow:0 5px 15px #e92a6026; }
.favorites :deep(b) { font-size:18px; font-weight:640; }
.welcome { gap:14px; text-align:left; }
.welcome span { flex:none; display:grid; place-items:center; background:linear-gradient(145deg,#ffac91,#f74765 65%,#dc2b68); color:white; }
.welcome b { flex:1; min-width:0; }
.welcome small { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.favorites.echo { position:relative; margin:18px 0 12px; overflow:hidden; background:none; border-color:#943c170f; box-shadow:0 5px 14px #61261314; }
.echo .print { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:70% 50%; }
.welcome.echo b { position:relative; font-weight:670; padding-left:10px; letter-spacing:.035em; }
.welcome.echo > svg { position:relative; color:inherit; font-size:18px; }
@media(min-width:445px) { .echo .print { left:auto; width:380px; mask-image:linear-gradient(to right,transparent,#000 30%); } }
.welcome > svg,small,.empty { color:var(--text-secondary); }
small { display:block; font-size:14px; font-weight:450; margin-top:6px; }
.artists { display:flex; gap:16px; overflow-x:auto; margin-inline:calc(-1 * var(--edge)); padding:7px var(--edge) 12px; }
.artists button { flex:0 0 clamp(76px,21vw,104px); min-width:0; }
.artists span { position:relative; display:grid; place-items:center; aspect-ratio:1; border-radius:50%; overflow:hidden;
  font-size:25px; color:var(--ink); background:rgba(var(--accent-rgb),.1); box-shadow:0 3px 10px #15142a0e; }
.artists img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
.artists b { display:block; margin-top:9px; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; font-weight:550; font-size:14px; }
.section-title { margin-right:-9px; }
.section-title small { margin:1px auto 0 6px; }
.empty,form { border-radius:18px; background:var(--bg-subtle); font-size:14px; padding:19px 16px; }
form { padding-block:6px; margin-bottom:9px; gap:14px; }
form button { height:42px; color:var(--ink); }
form button:disabled { opacity:.5; }
input { flex:1; min-width:0; font-size:16px; outline:none; background:transparent; }
</style>
