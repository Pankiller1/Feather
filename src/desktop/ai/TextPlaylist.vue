<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconSearch from '@iconify/icons-tabler/search';
import iconSparkles from '@iconify/icons-tabler/sparkles';
import { useI18n } from '@/i18n';
import { getMusicScope, getScopeRevision } from '@/services/providers/context';
import { getCatalog } from '@/services/providers/registry';
import { useNetworkStore } from '@/stores/network';
import type { Song } from '@/types/music';
import { useDesktopText } from '../desktopText';
import { aiError } from './client';
import { useIntelligence } from './service';
import {
  localRecording, localTextMatches, lookupText, lookupTextMatches, parseTextPlaylist,
  selectedTextSongs, textLengthLimit, textPlaylistTask, textTrackLimit, type TextMatch,
} from './textPlaylist';

const props = defineProps<{ library: Song[] }>();
const emit = defineEmits<{ selection: [value: { name: string; songs: Song[] }] }>();
const tr = useDesktopText();
const { t, effectiveLocale } = useI18n();
const ai = useIntelligence();
const network = useNetworkStore();
const platform = computed(() => t(getMusicScope().platform === 'netease' ? 'platforms.netease' : 'platforms.kugou'));
const source = ref('');
const searchOnline = ref(true);
const name = ref('');
const notice = ref('');
const rows = ref<TextMatch[]>([]);
const selected = computed(() => selectedTextSongs(rows.value));
const resolved = computed(() => rows.value.filter(r => r.choice >= 0));
const allChecked = computed(() => resolved.value.length > 0 && resolved.value.every(r => r.checked));
const reading = ref(false);
const matching = ref<TextMatch>();
const busy = computed(() => reading.value || !!matching.value);
const editing = ref<TextMatch>();
const keyword = ref('');
let revision = 0;

function publish() {
  emit('selection', { name: name.value, songs: selected.value });
}
function cancel() {
  revision++;
  if (reading.value) ai.cancelTool('organizer');
  reading.value = false;
  matching.value = undefined;
}
function reset() {
  cancel();
  editing.value = undefined;
  rows.value = [];
  name.value = notice.value = keyword.value = '';
  publish();
}
watch(getScopeRevision, () => { source.value = ''; reset(); }, { flush: 'sync' });
onBeforeUnmount(cancel);
onDeactivated(() => { cancel(); publish(); });

async function lookup(targets: TextMatch[], correction?: string) {
  const catalog = getCatalog();
  if (!catalog || !targets.length || !network.isOnline || !searchOnline.value) return publish();
  const current = ++revision;
  editing.value = undefined;
  try {
    await lookupTextMatches(targets, getMusicScope().platform, catalog,
      () => current === revision && network.isOnline,
      row => { matching.value = row; }, correction);
  } finally {
    if (current === revision) {
      matching.value = undefined;
      publish();
    }
  }
}

async function recognize() {
  const text = source.value.trim();
  if (busy.value || ai.busy.organizer || !text || source.value.length > textLengthLimit) return;
  reset();
  const current = revision;
  reading.value = true;
  try {
    const answer = await ai.ask('organizer', effectiveLocale.value, textPlaylistTask, { text });
    if (current !== revision) return;
    reading.value = false;
    const result = parseTextPlaylist(answer, text);
    if (!result.tracks.length) {
      notice.value = tr('没有识别出曲目，请补充歌名或歌手。', '沒有辨識出曲目，請補充歌名或歌手。', 'No tracks found. Add song titles or artists.');
      return;
    }
    name.value = result.name || tr('从文字导入', '從文字匯入', 'Imported from text');
    rows.value = localTextMatches(result.tracks, props.library, getMusicScope().platform);
    const missing = rows.value.filter(r => !r.checked);
    if (missing.length && searchOnline.value && network.isOnline) await lookup(missing);
    else publish();
  } catch (error) {
    if (current === revision) notice.value = aiError(error, tr);
  } finally {
    if (current === revision) reading.value = false;
  }
}

function edit(row: TextMatch) {
  editing.value = editing.value === row ? undefined : row;
  keyword.value = lookupText(row.mention);
}
function search(row: TextMatch) {
  const query = keyword.value.trim();
  if (!query || busy.value) return;
  return lookup([row], query === lookupText(row.mention) ? undefined : query);
}
function toggleAll() {
  const check = !allChecked.value;
  resolved.value.forEach(row => { row.checked = check; });
  publish();
}
function describe(song: Song) {
  const seconds = Math.floor(song.duration);
  const time = seconds > 0 ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : '';
  return [song.title, song.artist, song.album, time, localRecording(song) ? tr('本地', '本機', 'Local') : ''].filter(Boolean).join(' · ');
}
</script>

<template>
  <section data-text-playlist class="text-playlist">
    <textarea v-model="source" :disabled="busy" rows="4" @input="reset"
      :aria-label="tr('歌单原文', '歌單原文', 'Playlist text')"
      :placeholder="tr('粘贴聊天里的推荐、演出曲目单或带时间戳的歌曲列表', '貼上聊天中的推薦、演出曲目單或含時間戳記的歌曲清單', 'Paste recommendations, a concert setlist, or a list with timestamps')" />
    <div class="hint">
      <span>{{ tr('识别时会把上方文字发送给 AI，请先删去私人信息。每次最多', '辨識時會將上方文字傳給 AI，請先刪去私人資訊。每次最多', 'The text above goes to AI. Remove personal details first. Up to') }}
        {{ textTrackLimit }} {{ tr('首', '首', 'tracks') }}</span>
      <span :class="{ limit: source.length > textLengthLimit }">{{ source.length }} / {{ textLengthLimit }}</span>
    </div>
    <div class="toolbar">
      <label><input v-model="searchOnline" type="checkbox" :disabled="busy" />
        {{ tr('用', '用', 'Search') }} {{ platform }} {{ tr('补搜未匹配的歌名与歌手', '補搜未配對的歌名與歌手', 'for missing titles and artists') }}</label>
      <div v-if="busy" class="progress" role="status">
        <small v-if="reading">{{ tr('正在识别…', '正在辨識…', 'Reading…') }}</small>
        <small v-else-if="matching">{{ tr('正在匹配', '正在配對', 'Matching') }} {{ rows.indexOf(matching) + 1 }} / {{ rows.length }}</small>
        <button type="button" @click="cancel(); publish()">{{ tr('停止', '停止', 'Stop') }}</button>
      </div>
      <button v-else class="primary" type="button" data-text-recognize
        :disabled="!!ai.busy.organizer || !source.trim() || source.length > textLengthLimit" @click="recognize">
        <Icon :icon="iconSparkles" width="15" />{{ tr('识别曲目', '辨識曲目', 'Find tracks') }}
      </button>
    </div>
    <small v-if="searchOnline && !network.isOnline">{{ tr('当前离线，仅匹配本地曲库。', '目前離線，僅配對本機曲庫。', 'Offline. Only known tracks will be matched.') }}</small>
    <small v-if="notice" role="status">{{ notice }}</small>
    <template v-if="rows.length">
      <div class="summary">
        <label><input type="checkbox" :checked="allChecked" :disabled="busy || !resolved.length" @change="toggleAll" />
          {{ tr('全选已匹配', '全選已配對', 'Select matched') }}</label>
        <small role="status">
          {{ tr('已选', '已選', 'Selected') }} {{ selected.length }} / {{ rows.length }} ·
          {{ tr('保留原顺序，相同录音只收录一次', '保留原順序，相同錄音只匯入一次', 'Original order, one copy per recording') }}
        </small>
      </div>
      <div v-for="(row, i) in rows" :key="i" class="entry">
        <div class="track">
          <label :title="lookupText(row.mention)">
            <input v-model="row.checked" type="checkbox" :disabled="busy || row.choice < 0" @change="publish" />
            <span>{{ row.mention.title }}<small v-if="row.mention.artist"> · {{ row.mention.artist }}</small></span>
          </label>
          <select v-if="row.options.length" v-model="row.choice" :disabled="busy" :aria-label="lookupText(row.mention)"
            :title="row.choice >= 0 ? describe(row.options[row.choice]) : ''" @change="row.checked = row.choice >= 0; publish()">
            <option :value="-1">{{ tr('请选择版本', '請選擇版本', 'Choose a recording') }}</option>
            <option v-for="(song, n) in row.options" :key="n" :value="n">{{ describe(song) }}</option>
          </select>
          <small v-else-if="matching === row">{{ tr('搜索中…', '搜尋中…', 'Searching…') }}</small>
          <small v-else>{{ tr('未匹配', '未配對', 'No match') }}</small>
          <button v-if="searchOnline && network.isOnline" type="button" :disabled="busy" :aria-expanded="editing === row"
            :aria-label="tr('搜索其他版本', '搜尋其他版本', 'Find another recording') + ' · ' + row.mention.title"
            :title="tr('搜索其他版本', '搜尋其他版本', 'Find another recording')" @click="edit(row)">
            <Icon :icon="iconSearch" width="15" />
          </button>
        </div>
        <small v-if="row.failed">{{ tr('未获得新结果，可单独重试', '未取得新結果，可單獨再試', 'No new results. Retry this track.') }}</small>
        <div v-if="editing === row" class="edit">
          <input v-model="keyword" type="text" maxlength="201" :aria-label="tr('搜索歌名和歌手', '搜尋歌名和歌手', 'Search by title and artist')"
            @keydown.enter.stop.prevent="search(row)" @keydown.esc.stop="editing = undefined" />
          <button type="button" :disabled="!keyword.trim()" @click="search(row)">
            {{ tr('搜索', '搜尋', 'Search') }} {{ platform }}
          </button>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.text-playlist { color:var(--text-primary); font-size:13px; container-type:inline-size }
textarea,select,input[type=text],button { font:inherit; color:inherit; border:1px solid var(--dt-hairline); border-radius:10px; background:var(--bg-subtle); padding:8px 10px; min-width:0 }
textarea,input[type=text] { user-select:text; width:100% }
textarea { display:block; resize:vertical; min-height:76px; line-height:1.6 }
.hint,.toolbar,.summary,.edit,.progress,label,button { display:flex; align-items:center; gap:8px }
.hint,.toolbar,.summary { justify-content:space-between; flex-wrap:wrap; margin-top:10px }
.hint,small { color:var(--text-secondary); font-size:12px; line-height:1.6 }
.hint .limit { color:#df5158 }
.summary { padding:9px 0; border-bottom:1px solid var(--dt-hairline) }
button,select,input[type=checkbox],label { cursor:pointer }
button { border-radius:16px; padding:7px 11px; white-space:nowrap }
button.primary { color:var(--accent-fg); background:var(--accent); font-weight:600; padding:9px 15px; border:none }
button:disabled { opacity:.5; cursor:default }
input[type=checkbox] { accent-color:var(--accent); flex:none }
.entry { padding:9px 0; border-bottom:1px solid var(--dt-hairline) }
.track { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.6fr) auto; gap:10px; align-items:center }
.track button { padding:8px; border:none }
.track label span,select { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
select { width:100% }
.edit { margin-top:6px }
@container (max-width:490px) {
  .track { grid-template-columns:minmax(0,1fr) auto }
  .track label { grid-column:1/-1 }
}
</style>
