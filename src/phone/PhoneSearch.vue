<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { Icon } from '@iconify/vue';
import search from '@iconify/icons-tabler/search';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { usePlayerStore } from '@/stores/player';
import PhoneCollections from './PhoneCollections.vue';
import type { Song, PlaylistSummary } from '@/types/music';
import PhonePopup from './PhonePopup.vue';
import { rememberQuery, useSearchHistory, type RecentQuery } from './searchHistory';
import { useLongPress } from './useLongPress';
import PhoneSongs from './PhoneSongs.vue';

const props = defineProps<{ picker?: boolean }>();
defineEmits<{ close: []; open: [list: PlaylistSummary, source: HTMLElement | null] }>();
const playlists = ref<PlaylistSummary[]>([]);
const byList = ref(false);
const moreLists = ref(false);
const player = usePlayerStore();
const query = ref('');
const songs = ref<Song[]>([]);
const pending = ref(false);
const failed = ref(false);
const total = ref(0);
const field = ref<HTMLInputElement>();
onMounted(() => field.value?.focus());
const { rows, save } = useSearchHistory();
const recent = computed(() => props.picker ? rows.value.filter(row => !row.byList) : rows.value);
const clearing = ref(false);
const press = useLongPress<RecentQuery>(item => save(rows.value.filter(row => row !== item)));
let immediate = false;
let committed = false;
function remember() {
  if (committed || !query.value.trim()) return;
  committed = true;
  save(rememberQuery(rows.value, query.value, byList.value));
}
function clear() {
  save(props.picker ? rows.value.filter(row => row.byList) : []);
  clearing.value = false;
}
function recall(event:MouseEvent, item:RecentQuery) {
  if (press.skip(event)) return;
  immediate = true;
  byList.value = item.byList;
  query.value = item.term;
  field.value?.blur();
}
function submit(event:KeyboardEvent) {
  if (event.isComposing) return;
  remember();
  field.value?.blur();
}
let revision = 0;
onBeforeUnmount(() => {
  revision++;
  if (songs.value.length || playlists.value.length) remember();
});
let page = 0;
async function request() {
  const term = query.value.trim();
  if (!term) return;
  const token = ++revision;
  pending.value = true;
  failed.value = false;
  try {
    if (byList.value) {
      const results = await kugouApi.searchPlaylists(term, page + 1, 20);
      if (token !== revision) return;
      page++;
      const unique = new Map([...playlists.value, ...results].map(item => [item.id, item]));
      moreLists.value = results.length >= 20 && unique.size > playlists.value.length;
      playlists.value = [...unique.values()];
      return;
    }
    const result = await kugouApi.searchSongs(term, page + 1, 35);
    if (token !== revision) return;
    page++;
    songs.value = [...songs.value, ...result.songs];
    total.value = result.songs.length ? result.total : songs.value.length;
  } catch {
    if (token === revision) failed.value = true;
  } finally {
    if (token === revision) pending.value = false;
  }
}
watch([query, byList], ([value], [previous, wasList], cleanup) => {
  if (!value.trim() && previous.trim() && !committed && (songs.value.length || playlists.value.length)) {
    save(rememberQuery(rows.value, previous, wasList));
  }
  revision++;
  committed = false;
  const parent = field.value?.closest('.phone-page,.sheet-body');
  if (parent) parent.scrollTop = 0;
  page = 0;
  total.value = 0;
  songs.value = [];
  playlists.value = [];
  moreLists.value = false;
  failed.value = false;
  pending.value = !!value.trim();
  if (!pending.value) return;
  if (immediate) {
    immediate = false;
    remember();
    void request();
    return;
  }
  const timer = setTimeout(request, 330);
  cleanup(() => { clearTimeout(timer); revision++; });
});
function choose(song: Song) {
  remember();
  field.value?.blur();
  if (props.picker) { player.appendToQueue(song); return; }
  void player.playSong(song);
}
</script>

<template>
  <div class="tools" :class="{ picker }">
    <div class="finder">
      <label><Icon :icon="search"/><input ref="field" v-model="query" type="search" :placeholder="picker ? '搜索歌曲、歌手' : '搜索歌曲、歌手、歌单'" enterkeyhint="search" @keydown.enter="submit" /></label>
      <button @click="$emit('close')">取消</button>
    </div>
    <div v-if="!picker" class="kinds">
      <button :aria-pressed="!byList" @click="byList = false">歌曲</button>
      <button :aria-pressed="byList" @click="byList = true">歌单</button>
    </div>
  </div>
  <section v-if="!query.trim() && recent.length" class="history">
    <div><h3>最近搜索</h3><button @click="clearing = true">清空</button></div>
    <button v-for="item in recent" :key="item.term" class="chip"
      @pointerdown="press.down($event,item)" @pointermove="press.move" @pointerup="press.cancel"
      @pointercancel="press.cancel" @lostpointercapture="press.cancel" @contextmenu.prevent
      @click="recall($event,item)">{{ item.term }}</button>
    <PhonePopup v-if="clearing" title="清空搜索历史" @close="clearing = false">
      <p>清空{{ picker ? '歌曲' : '' }}搜索历史？</p>
      <footer><button @click="clearing = false">取消</button><button class="danger" @click="clear">清空</button></footer>
    </PhonePopup>
  </section>
  <PhoneCollections v-else-if="byList" layout="list" :lists="playlists" @open="(list, el) => { remember(); field?.blur(); $emit('open',list,el); }" />
  <PhoneSongs v-else paged :songs="songs" :picker="picker" @select="choose" @action="remember"/>
  <div class="hint">
    <span v-if="pending">正在搜索…</span>
    <button v-else-if="failed" @click="request">搜索失败，点击重试</button>
    <span v-else-if="query.trim() && !(byList ? playlists : songs).length">没有找到匹配的结果</span>
    <button v-else-if="byList ? moreLists : songs.length < total" @click="request">更多结果</button>
    <span v-else-if="!query.trim() && picker">点歌会排到队尾，点跳转图标可优先唱</span>
  </div>
</template>

<style scoped>
.history { display:flex; flex-wrap:wrap; gap:9px; padding-top:8px; }
.history div { width:100%; display:flex; align-items:center; justify-content:space-between; }
.history h3 { font-size:17px; font-weight:640; }
.history div button { min-height:44px; min-width:44px; color:var(--text-secondary); font-size:14px; }
.chip { color:var(--text-primary); background:var(--bg-subtle); border-radius:24px; padding:0 15px; min-height:38px; max-width:100%; text-overflow:ellipsis; overflow:hidden; white-space:nowrap; user-select:none; -webkit-touch-callout:none; }
.tools.picker { background:transparent; position:static; }
.tools { position:sticky; top:0; z-index:1; background:var(--bg-canvas); padding-bottom:8px; }
.finder { display:flex; align-items:center; gap:14px; padding:8px 0 12px; }
.finder label { height:46px; flex:1; display:flex; align-items:center; gap:9px; padding:0 14px; background:var(--bg-subtle); color:var(--text-secondary); font-size:20px; border-radius:15px; min-width:0; }
input { font-size:16px; outline:none; color:var(--text-primary); min-width:0; flex:1; background:none; }
button { color:var(--ink); font-size:15px; }
.kinds { display:flex; gap:6px; }
.kinds button { height:38px; padding:0 19px; border-radius:20px; color:var(--text-secondary); }
.kinds [aria-pressed=true] { color:var(--ink); background:rgba(var(--accent-rgb),.12); font-weight:600; }
.hint { padding:22px 0; text-align:center; font-size:14px; color:var(--text-secondary); }
</style>
