<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import gear from '@iconify/icons-tabler/settings';
import grid from '@iconify/icons-tabler/layout-grid';
import rows from '@iconify/icons-tabler/list';
import plus from '@iconify/icons-tabler/plus';
import PhonePullRefresh from './PhonePullRefresh.vue';
import right from '@iconify/icons-tabler/chevron-right';
import user from '@iconify/icons-tabler/user';
import { useAccountsStore } from '@/stores/accounts';
import { usePlaylistsStore } from '@/stores/playlists';
import { useUiStore } from '@/stores/ui';
import type { PlaylistSummary } from '@/types/music';
import PhoneCollections from './PhoneCollections.vue';

const emit = defineEmits<{
  open: [list: PlaylistSummary, source: HTMLElement | null];
  album: [list: PlaylistSummary];
  settings: []; account: [];
}>();
const accounts = useAccountsStore();
const lists = usePlaylistsStore();
const ui = useUiStore();
const me = computed(() => accounts.isLoggedIn ? accounts.activeAccount : null);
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
defineExpose({ back });
</script>

<template>
  <PhonePullRefresh class="mine" :refresh="() => lists.fetchPlaylists(true)" :disabled="!me || lists.syncing">
    <header>
      <h1>我的</h1>
      <button class="gear" aria-label="设置" @click="emit('settings')"><Icon :icon="gear" /></button>
    </header>
    <button class="identity" @click="me ? emit('account') : ui.loginModalOpen = true">
      <span class="avatar"><img v-if="me?.avatar" :src="me.avatar" alt="" /><Icon v-else :icon="user" /></span>
      <span class="person" :class="{ vip:me?.isVip }">
        <b>{{ me?.nickname || (me ? '酷狗音乐' : '登录酷狗音乐') }}</b>
        <strong v-if="me?.isVip">VIP</strong>
        <small v-if="!me">同步喜欢的歌曲和歌单</small>
      </span>
      <Icon :icon="right" />
    </button>
    <template v-if="me">
      <PhoneCollections v-if="lists.favoritePlaylist" layout="list" :lists="[lists.favoritePlaylist]" @open="(list, el) => emit('open',list,el)" />
      <button v-if="lists.lastSyncError" class="phone-note" @click="lists.fetchPlaylists(true)">歌单同步失败，点击重试</button>
      <div v-for="(group,i) in groups" :key="group.title">
        <div class="section-title">
          {{ group.title }}<small>{{ group.rows.length }}</small>
          <button v-if="!i" :aria-label="useGrid ? '列表显示' : '网格显示'" @click="useGrid = !useGrid"><Icon :icon="useGrid ? rows : grid" /></button>
          <button v-if="!i" aria-label="新建歌单" @click="creating ? back() : showCreate()"><Icon :icon="plus" /></button>
        </div>
        <form v-if="!i && creating" @submit.prevent="save">
          <input ref="field" v-model="name" maxlength="40" placeholder="歌单名称" enterkeyhint="done" />
          <button type="button" @click="back">取消</button>
          <button :disabled="saving || !name.trim()">{{ saving ? '创建中' : '创建' }}</button>
        </form>
        <PhoneCollections v-if="group.rows.length" :layout="useGrid ? 'grid' : 'list'" :lists="group.rows" @open="(list,el) => emit('open',list,el)" />
        <p v-else class="empty">{{ lists.loading ? '正在同步…' : i ? '收藏的歌单会显示在这里' : '轻点 ＋ 新建歌单' }}</p>
      </div>
      <template v-if="albums.length">
        <div class="section-title">收藏的专辑<small>{{ albums.length }}</small></div>
        <PhoneCollections :layout="useGrid ? 'grid' : 'list'" :lists="albums" @open="row => emit('album', row)" />
      </template>
    </template>
  </PhonePullRefresh>
</template>

<style scoped>
.mine { background:radial-gradient(ellipse 95% 36% at 28% 0,rgba(var(--accent-rgb),.11),transparent); }
header,.identity,.avatar,form { display:flex; align-items:center; }
header { margin-right:-8px; min-height:48px; }
h1 { flex:1; font-weight:720; font-size:28px; letter-spacing:-1px; }
header button,.section-title button { display:grid; place-items:center; width:44px; height:44px; font-size:21px; }
header .gear { font-size:24px; }
.identity { text-align:left; width:100%; gap:16px; margin:23px 0 26px; }
.avatar { flex:none; width:72px; height:72px; justify-content:center; background:rgba(var(--accent-rgb),.12); color:var(--ink); border-radius:50%; overflow:hidden; font-size:36px; }
.avatar img { width:100%; height:100%; object-fit:cover; }
.person { flex:1; min-width:0; }
.person.vip { display:flex; align-items:center; flex-wrap:wrap; gap:5px 9px; }
.person b { display:block; font-size:21px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.identity > svg,small,.empty { color:var(--text-secondary); }
small { display:block; font-size:14px; font-weight:450; margin-top:6px; }
strong { font-size:11px; font-weight:750; padding:2px 7px; border-radius:8px; background:#ffdeab; color:#6b3905; flex:none; }
.section-title { margin-right:-9px; }
.section-title small { margin:1px auto 0 6px; }
.empty,form { border-radius:18px; background:var(--bg-subtle); font-size:14px; padding:19px 16px; }
form { padding-block:6px; margin-bottom:9px; gap:14px; }
form button { height:42px; color:var(--ink); }
form button:disabled { opacity:.5; }
input { flex:1; min-width:0; font-size:16px; outline:none; background:transparent; }
</style>
