<script setup lang="ts">
import { computed, nextTick, ref, shallowReactive, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconPlus from '@iconify/icons-tabler/plus';
import { useI18n } from '@/i18n';
import type { Song } from '@/types/music';
import { useDesktopText } from '../desktopText';
import type { PlaylistGroup } from './organize';
import PlaylistActions from './PlaylistActions.vue';

const props = defineProps<{
  groups: PlaylistGroup[];
  categories?: boolean;
  disabled?: boolean;
  evidence?: Map<Song, string>;
}>();
const tr = useDesktopText();
const { t } = useI18n();
const active = ref(0);
const shown = ref(50);
const top = ref<HTMLElement>();
const nameLabel = computed(() => tr('歌单名称', '歌單名稱', 'Playlist name'));
function draft(group: PlaylistGroup) {
  return shallowReactive({
    name: group.name, checked: true,
    rows: shallowReactive(group.songs.map(song => shallowReactive({ song, checked: true }))),
  });
}
const drafts = shallowReactive<ReturnType<typeof draft>[]>([]);
watch(() => props.groups, groups => {
  drafts.splice(0, drafts.length, ...groups.map(draft));
  active.value = 0;
  shown.value = 50;
}, { immediate: true });
const current = computed(() => drafts[active.value]);
const all = computed(() => current.value.rows.every(r => r.checked));
const selected = computed(() => drafts.filter(g => g.checked).map(g => ({
  name: g.name, songs: g.rows.filter(r => r.checked).map(r => r.song),
})).filter(g => g.songs.length));
defineExpose({ selected });
function show(index: number) {
  active.value = index;
  shown.value = 50;
  void nextTick(() => {
    const panel = top.value?.closest('.ma-panel');
    if (panel && top.value && top.value.getBoundingClientRect().top < panel.getBoundingClientRect().top) {
      top.value.scrollIntoView({ block: 'start' });
    }
  });
}
function addGroup() {
  show(drafts.push(draft({ name: tr('新歌单', '新歌單', 'New playlist') + ' ' + (drafts.length + 1), songs: [] })) - 1);
}
function move(row: number, event: Event) {
  const to = Number((event.target as HTMLSelectElement).value);
  if (!drafts[to] || to === active.value) return;
  const [item] = current.value.rows.splice(row, 1);
  item.checked = true;
  drafts[to].rows.push(item);
}
function duration(seconds: number) {
  return seconds > 0 ? Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0') : '—';
}
function toggleAll() {
  const next = !all.value;
  for (const row of current.value.rows) row.checked = next;
}
</script>

<template>
  <section v-if="current" class="preview" data-playlist-preview>
    <div :class="{ 'has-categories': categories }">
      <aside v-if="categories" class="dt-scroll">
        <p class="ma-note">{{ tr('勾选要保存的分组', '勾選要儲存的分組', 'Select groups to save') }}</p>
        <div v-for="(g, index) in drafts" :key="index" class="category" :class="{ active: active === index }">
          <input v-model="g.checked" type="checkbox" :aria-label="g.name" />
          <button :aria-pressed="active === index" @click="show(index)" :title="g.name"><span>{{ g.name || nameLabel }}</span><small>{{ g.rows.length }}</small></button>
        </div>
        <button class="ma-btn" @click="addGroup"><Icon :icon="iconPlus" />{{ tr('新分组','新分組','Add group') }}</button>
      </aside>
      <div class="track-list">
        <div class="ma-row list-title" ref="top">
          <input v-if="current.rows.length" type="checkbox" :checked="all" :indeterminate="!all && current.rows.some(r => r.checked)"
            :aria-label="tr('全选本组', '全選本組', 'Select all tracks')" @change="toggleAll" />
          <input v-model="current.name" class="ma-field ma-space" maxlength="80" :placeholder="nameLabel" :aria-label="nameLabel" />
          <span class="ma-note">{{ t('common.totalSongs', { count: current.rows.length }) }}</span>
        </div>
        <p v-if="!current.rows.length" class="ma-status">{{ tr('在其他组的歌曲旁选择这个分组，即可移入。','在其他組的歌曲旁選擇這個分組，即可移入。','Move tracks here using the menus in other groups.') }}</p>
        <div v-for="(row, i) in current.rows.slice(0, shown)" :key="active + '-' + i" class="track" :class="{ muted: !row.checked || !current.checked }">
          <label class="ma-label ma-space">
            <input v-model="row.checked" type="checkbox" :aria-label="row.song.title" />
            <span class="ma-space">
              <b :title="row.song.title">{{ row.song.title }}</b>
              <small :title="[row.song.artist, row.song.album].filter(Boolean).join(' · ')">{{ row.song.artist }}<template v-if="row.song.album"> · {{ row.song.album }}</template></small>
              <small v-if="evidence?.get(row.song)" class="basis" :title="evidence.get(row.song)">{{ evidence.get(row.song) }}</small>
            </span>
          </label>
          <span class="time">{{ duration(row.song.duration) }}</span>
          <select v-if="categories" :key="current.rows.length" class="ma-field move" :value="active"
            :aria-label="tr('移动到', '移至', 'Move to') + ' · ' + row.song.title" @change="move(i,$event)">
            <option v-for="(g, j) in drafts" :key="j" :value="j">{{ g.name || nameLabel }}</option>
          </select>
        </div>
        <button v-if="shown < current.rows.length" class="ma-btn mt-2" @click="shown += 50">{{ tr('显示更多', '顯示更多', 'Show more') }}</button>
      </div>
    </div>
    <PlaylistActions :groups="selected" :disabled="disabled" />
  </section>
</template>

<style scoped>
.preview { margin-top:16px; border-top:1px solid var(--dt-hairline); padding-top:14px }
.has-categories { display:grid; grid-template-columns:minmax(145px,25%) minmax(0,1fr); gap:18px; align-items:start }
aside { position:sticky; top:-6px; max-height:min(450px,calc(100vh - 270px)) }
aside p { margin:1px 0 8px 5px }
aside .ma-btn { margin-top:8px; color:var(--text-secondary) }
.category,.category button,.track { display:flex; align-items:center; gap:9px; min-width:0 }
.category { padding-left:8px; border-radius:10px; margin-bottom:3px }
.category.active { background:var(--dt-selected-row); color:var(--accent) }
.category:hover,.track:hover { background:var(--dt-hover-row) }
.category button { flex:1; cursor:pointer; padding:9px 10px 9px 0; justify-content:space-between; font-weight:550 }
.category span,small,.track b { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.track-list { min-width:0 }
.list-title { padding:0 7px 8px; gap:12px }
.list-title .ma-field { background:transparent; font-size:15px; font-weight:620; padding:5px 8px }
.track { padding:9px 7px; border-bottom:1px solid var(--dt-hairline); gap:12px }
.track .ma-label { min-width:0; gap:12px }
.track b { font-weight:550; font-size:14px }
.track small,.time,.category small { font-size:12px; color:var(--text-secondary); font-variant-numeric:tabular-nums }
.track .basis { margin-top:2px; font-size:11px; color:color-mix(in srgb,var(--accent) 64%,var(--text-primary)) }
.track.muted { opacity:.55 }
.track .move { width:30%; max-width:142px; padding:6px; font-size:12px }
</style>
