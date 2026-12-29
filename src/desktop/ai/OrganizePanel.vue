<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconSparkles from '@iconify/icons-tabler/sparkles';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';
import { useStatsStore } from '@/stores/stats';
import { getTrackTags, type TrackTags } from '@/services/kugou/trackTags';
import { canUseKugou, getMusicScope, getScopeRevision } from '@/services/providers/context';
import { getCatalog } from '@/services/providers/registry';
import type { Song } from '@/types/music';
import { useDesktopText } from '../desktopText';
import { useDesktopMixesStore } from '../desktopMixesStore';
import { resolveMix, type MixCandidate } from '../smartMixes';
import { useIntelligence, type MusicSource } from './service';
import { aiError } from './client';
import {
  classifyPlaylist, directCategory, needsClassification, scanPlaylist, ORGANIZE_BATCH_SIZE,
  type OrganizeBy, type PlaylistGroup,
} from './organize';
import TextPlaylist from './TextPlaylist.vue';
import PlaylistPreview from './PlaylistPreview.vue';
import PlaylistActions from './PlaylistActions.vue';

const props = defineProps<{ source?: MusicSource; pool: MixCandidate[]; candidates: MixCandidate[]; library: Song[] }>();
const { t, effectiveLocale } = useI18n();
const tr = useDesktopText();
const ai = useIntelligence();
const player = usePlayerStore();
const stats = useStatsStore();
const mixes = useDesktopMixesStore();
const modes = computed(() => ({
  classify: tr('分类整理', '分類整理', 'Group tracks'),
  duplicates: tr('查重与版本', '查重與版本', 'Duplicates & versions'),
  idle: tr('很久没听', '很久沒聽', 'Rediscover'),
  text: tr('文字导入', '文字匯入', 'Import text'),
}));
const criteria = computed(() => ({
  genre: tr('按曲风', '依曲風', 'Genre'), custom: tr('自定义需求', '自訂需求', 'Your instructions'),
  language: tr('按语种', '依語言', 'Language'), decade: tr('按年代', '依年代', 'Decade'),
  mood: tr('按心情', '依心情', 'Mood'), scene: tr('按场景', '依情境', 'Activity'),
}));
const mode = ref<keyof typeof modes.value>('classify');
const by = ref<OrganizeBy>('genre');
const genres = ref('');
const custom = ref('');
const days = ref(90);
const fill = ref(true);
const all = computed(() => props.candidates.map(candidate => candidate.song));
const full = shallowRef<MusicSource>();
const sourceKey = ref(props.source ? 'source' : 'all');
const choices = computed(() => [
  ...(props.source ? [{ key: 'source', name: props.source.name, read: () => full.value ?? props.source! }] : []),
  { key: 'all', name: tr('本机已知曲目', '本機已知曲目', 'Known tracks'), read: () => ({ songs: all.value }) },
  { key: 'liked', name: tr('已加载的收藏', '已載入的收藏', 'Known favorites'), read: () => ({ songs: props.candidates.filter(c => c.liked).map(c => c.song) }) },
  { key: 'queue', name: tr('播放队列', '播放佇列', 'Queue'), read: () => ({ songs: player.queue }) },
  { key: 'local', name: tr('本地音乐', '本機音樂', 'Local music'), read: () => ({ songs: props.library }) },
  { key: 'recent', name: tr('最近播放', '最近播放', 'Recently played'), read: () => ({ songs: player.recentPlays }) },
  ...mixes.items.map(item => ({
    key: 'saved-' + item.id, name: item.name,
    read: () => ({ songs: item.kind === 'saved' ? item.songs : resolveMix(props.pool, item.recipe, new Date()) }),
  })),
]);
const current = computed<MusicSource>(() => {
  const choice = choices.value.find(c => c.key === sourceKey.value);
  return choice ? { name: choice.name, ...choice.read() } : { name: '', songs: [] };
});
const count = computed(() => current.value.songs.length);
const partial = computed(() => (current.value.total || 0) > count.value);
const needsLoad = computed(() => partial.value && !!current.value.playlistId && !full.value);
const hasTags = computed(() => by.value !== 'custom' && canUseKugou() &&
  current.value.songs.some(song => song.mixSongId && !song.localFilePath));
const useAI = computed(() => !hasTags.value || fill.value);
const limit = computed(() => Math.ceil(count.value / ORGANIZE_BATCH_SIZE));
const disabled = computed(() => !count.value || needsLoad.value ||
  (mode.value === 'classify' && by.value === 'custom' && !custom.value.trim()));
const groups = shallowRef<PlaylistGroup[]>([]);
const evidence = shallowRef<Map<Song, string>>();
const report = shallowRef<ReturnType<typeof scanPlaylist>>();
const progress = ref('');
const notice = ref('');
const error = ref('');
const imported = shallowRef<PlaylistGroup>({ name: '', songs: [] });
const importName = ref('');
function receive(group: PlaylistGroup) {
  if (imported.value.name !== group.name || !group.name) importName.value = group.name;
  imported.value = group;
}
let ticket = 0;
let loading: { aborted: boolean } | undefined;
function cancel() {
  ticket++;
  if (loading) loading.aborted = true;
  loading = undefined;
  if (progress.value) ai.cancelTool('organizer');
  progress.value = '';
}
onBeforeUnmount(cancel);
onDeactivated(cancel);
watch([sourceKey, mode, by, genres, custom, days, fill], () => {
  cancel();
  groups.value = [];
  report.value = evidence.value = undefined;
  error.value = notice.value = '';
  if (mode.value !== 'text') receive({ name: '', songs: [] });
}, { flush:'sync' });

async function loadFull() {
  const source = current.value;
  const catalog = getCatalog();
  if (!catalog || progress.value || !source.playlistId) return;
  const signal = loading = { aborted: false };
  const revision = getScopeRevision();
  const label = tr('正在载入完整歌单', '正在載入完整歌單', 'Loading playlist');
  progress.value = label;
  error.value = '';
  try {
    const result = await catalog.fetchAllPlaylistTracks({
      globalCollectionId: source.playlistId, signal, expectedCount: source.total,
      onProgress: (songs,total) => { if (!signal.aborted) progress.value = label + ' · ' + songs.length + '/' + total; },
    });
    if (signal.aborted || revision !== getScopeRevision()) return;
    if (!result.songs.length) throw new Error('empty');
    full.value = { ...source, ...result };
  } catch {
    if (!signal.aborted) error.value = tr('载入失败，请重试。', '載入失敗，請重試。', 'Could not load the playlist. Try again.');
  } finally {
    if (loading === signal) {
      loading = undefined;
      progress.value = '';
    }
  }
}

function scan(songs: Song[]) {
  const idle = mode.value === 'idle';
  const { userId, platform } = getMusicScope();
  const ready = stats.tracksAccountId === userId && stats.archiveScope.startsWith('.netease.') === (platform === 'netease');
  if (!ready && idle) {
    error.value = tr('听歌记录还在载入，请稍后重试。', '聆聽記錄仍在載入，請稍後再試。', 'History is loading. Try again shortly.');
    return;
  }
  const result = scanPlaylist(songs, ready ? stats.listenedTracks : {}, days.value, effectiveLocale.value, new Date(), ready ? stats.songs : {});
  const suffix = idle ? tr('重温', '重溫', 'Rediscovered') : tr('去重版','去重版','Cleaned');
  report.value = result;
  groups.value = [{ name: current.value.name + ' · ' + suffix, songs: idle ? result.idle : result.cleaned }];
  if (idle && !result.idle.length) notice.value = tr('没有符合条件的歌曲。','沒有符合條件的歌曲。','No matching tracks.');
}

function basis(tags: TrackTags | undefined, by: OrganizeBy) {
  if (!tags) return '';
  switch (by) {
    case 'genre': return tags.genres.join(' / ');
    case 'decade': return tags.year?.toString() ?? '';
    case 'mood': return tags.moods.join(' / ');
    case 'language': return tags.language ?? '';
    case 'scene': return tags.scenes.join(' / ');
    default: return '';
  }
}

async function run() {
  if (disabled.value || progress.value) return;
  const songs = current.value.songs.slice();
  error.value = notice.value = '';
  if (mode.value !== 'classify') return scan(songs);
  const id = ++ticket;
  const revision = getScopeRevision();
  function check() {
    if (id !== ticket || revision !== getScopeRevision()) throw new Error('cancelled');
  }
  const locale = effectiveLocale.value;
  const kind = by.value;
  const hint = kind === 'genre' ? genres.value : kind === 'custom' ? custom.value : '';
  const infer = useAI.value;
  const tagLabel = tr('读取酷狗标签', '讀取酷狗標籤', 'Reading KuGou tags');
  progress.value = tagLabel;
  try {
    const tags = hasTags.value ? await getTrackTags(songs, check, (done,total) => {
      progress.value = tagLabel + ' · ' + done + '/' + total;
    }) : new Map<Song, TrackTags>();
    check();
    const classify = (allowAI: boolean) => classifyPlaylist(songs, kind, hint, (task, input, batch, total) => {
      check();
      progress.value = tr('AI 正在分组', 'AI 正在分組', 'Grouping tracks') + ' · ' + batch + '/' + total;
      return ai.ask('organizer', locale, task, input);
    }, locale, tags, allowAI);
    let assisted = infer;
    let result: PlaylistGroup[];
    try {
      result = await classify(infer);
    } catch (e) {
      check();
      if (!infer || !songs.some(song => directCategory(kind, hint, tags.get(song)))) throw e;
      // Keep a usable tag-only preview if the model is unavailable.
      assisted = false;
      result = await classify(false);
      error.value = aiError(e, tr) + ' · ' + tr('已保留酷狗标签结果', '已保留酷狗標籤結果', 'Showing KuGou tags only');
    }
    check();
    const labels = new Map<Song,string>();
    let direct = 0;
    for (const song of songs) {
      const meta = tags.get(song);
      const text = basis(meta,kind);
      const parts: string[] = [];
      if (text) parts.push(tr('酷狗', '酷狗', 'KuGou') + ' · ' + text);
      if (directCategory(kind,hint,meta)) direct++;
      else if (assisted && needsClassification(kind,hint,meta)) parts.push(tr('AI 辅助', 'AI 輔助', 'AI assisted'));
      labels.set(song, parts.join(' · '));
    }
    evidence.value = labels;
    groups.value = result;
    if (hasTags.value) notice.value = tr('酷狗标签直接匹配', '酷狗標籤直接配對', 'Direct KuGou tag matches') + ' · ' + direct + '/' + songs.length;
  } catch (e) {
    if (id === ticket) error.value = aiError(e,tr);
  } finally {
    if (id === ticket) progress.value = '';
  }
}
</script>

<template>
  <section class="ma-panel dt-scroll">
    <div class="ma-row modes">
      <button v-for="(label, key) in modes" :key="key" class="ma-btn" :data-organize-mode="key" :aria-pressed="mode === key"
        @click="mode = key">{{ label }}</button>
    </div>
    <template v-if="mode === 'text'">
      <TextPlaylist :library="all" @selection="receive" />
      <template v-if="imported.songs.length">
        <input class="ma-field w-full mt-3" v-model="importName" maxlength="80" :aria-label="tr('歌单名称','歌單名稱','Playlist name')" />
        <PlaylistActions :groups="[{ name: importName, songs: imported.songs }]" />
      </template>
    </template>
    <template v-else>
      <div class="ma-row">
        <label class="ma-label ma-space">{{ tr('整理范围', '整理範圍', 'Source') }}
          <select class="ma-field ma-space" v-model="sourceKey" data-organize-source>
            <option v-for="choice in choices" :key="choice.key" :value="choice.key">{{ choice.name }}</option>
          </select>
        </label>
        <span class="ma-note">{{ t('common.totalSongs', { count }) }}<template v-if="partial"> / {{ current.total }}</template></span>
        <select v-if="mode === 'classify'" class="ma-field" v-model="by" data-organize-by :aria-label="tr('分类方式', '分類方式', 'Group by')">
          <option v-for="(label, key) in criteria" :key="key" :value="key">{{ label }}</option>
        </select>
        <select v-if="mode === 'idle'" class="ma-field" v-model="days" :aria-label="tr('未播天数', '未播天數', 'Days since last play')">
          <option v-for="n in [30,90,180,365]" :value="n" :key="n">{{ n }} {{ tr('天', '天', 'days') }}</option>
        </select>
      </div>
      <p class="ma-status" v-if="partial">{{ needsLoad ?
        tr('这个歌单还有其他页面，请先载入完整歌单。','這個歌單還有其他頁面，請先載入完整歌單。','Load the remaining pages before organizing.') :
        tr('部分曲目未载入或已合并，仅整理已显示的曲目。','部分曲目未載入或已合併，僅整理已顯示的曲目。','Some tracks are missing or merged. Only loaded tracks are included.') }}</p>
      <p v-else-if="!count" class="ma-status">{{ tr('这里还没有歌曲，试试其他范围或文字导入。','這裡還沒有歌曲，請選擇其他範圍或文字匯入。','No tracks here. Choose another source or import text.') }}</p>
      <template v-if="mode === 'classify'">
        <div v-if="by === 'genre'" class="ma-row mt-3">
          <input v-model="genres" autofocus maxlength="300" class="ma-field ma-space" data-genres
            @keydown.enter="!$event.isComposing && run()"
            :aria-label="tr('指定曲风', '指定曲風', 'Genre names')"
            :placeholder="tr('留空自动分类，或指定曲风，如华语流行、K-Pop、摇滚', '留空自動分類，或指定曲風，如華語流行、K-Pop、搖滾', 'Automatic, or enter genres such as C-Pop, K-Pop, Rock')" />
          <button class="ma-btn" @click="by = 'custom'">{{ tr('描述需求', '描述需求', 'Describe a task') }}</button>
        </div>
        <textarea v-else-if="by === 'custom'" v-model="custom" class="ma-field mt-3" maxlength="300" rows="3" data-custom
          :aria-label="criteria.custom" :placeholder="tr('把这张歌单分成适合通勤、跑步和睡前听的三组，给每组起个名字。','把這張歌單分成適合通勤、跑步和睡前聽的三組，給每組取個名字。','Split this playlist into commute, workout and bedtime sets. Name each one.')" />
        <label v-if="hasTags" class="ma-label mt-3">
          <input v-model="fill" type="checkbox" data-ai-fallback />
          {{ tr('酷狗标签缺失或有歧义时，让 AI 补充判断', '酷狗標籤缺漏或有歧義時，讓 AI 補充判斷', 'Use AI when KuGou tags are missing or ambiguous') }}
        </label>
      </template>
      <div class="ma-row mt-3">
        <div class="ma-space ma-note">
          <template v-if="mode === 'classify'">
            <template v-if="useAI">{{ tr('AI 只接收需求和需判断的曲目信息（歌名、歌手、专辑、标签），最多', 'AI 只接收需求和需判斷的曲目資訊（歌名、歌手、專輯、標籤），最多', 'AI receives your criteria and only the titles, artists, albums and tags needing review. Up to') }} {{ limit }} {{ tr('次。', '次。', 'requests.') }}</template>
            <template v-else>{{ tr('仅向酷狗查询标签，不调用 AI。','僅向酷狗查詢標籤，不呼叫 AI。','KuGou tags only. No AI requests.') }}</template>
            {{ tr('无法归类的歌曲放入「待确认」。', '無法分類的歌曲放入「待確認」。', 'Unresolved tracks go to Needs review.') }}
          </template>
          <template v-else-if="mode === 'duplicates'">{{ tr('在本机检查重复录音，优先保留可播放的高音质版本。现场、翻唱等版本分开保留。','在本機檢查重複錄音，優先保留可播放的高音質版本。現場、翻唱等版本分開保留。','Checks locally for duplicates and favors playable, high-quality copies. Keeps distinct versions.') }}</template>
          <template v-else>{{ tr('仅使用本机播放记录。没有记录时参考加入时间，两个时间都缺失时跳过。','僅使用本機播放記錄。沒有記錄時參考加入時間，兩者均缺時略過。','Uses local history or the date added. Skips tracks with neither date.') }}</template>
        </div>
        <template v-if="progress">
          <span role="status">{{ progress }}</span>
          <button class="ma-btn" @click="cancel">{{ t('common.cancel') }}</button>
        </template>
        <button v-else-if="needsLoad" class="ma-btn primary" @click="loadFull">{{ tr('载入全部','載入全部','Load all') }}</button>
        <button v-else class="ma-btn primary" data-organize-submit :disabled="disabled" @click="run">
          <Icon v-if="mode === 'classify' && useAI" :icon="iconSparkles" width="16" />{{ tr('生成预览', '產生預覽', 'Preview') }}
        </button>
      </div>
      <p v-if="error" class="ma-status" role="alert">{{ error }}</p>
      <p v-if="notice" class="ma-status" role="status">{{ notice }}</p>
      <template v-if="report && mode === 'duplicates'">
        <details v-for="key in (['duplicates','versions'] as const)" :key="key">
          <summary>{{ key === 'duplicates' ? tr('重复录音 · 每组保留首条','重複錄音 · 每組保留首筆','Duplicates · first copy kept') : tr('不同版本 · 均保留','不同版本 · 均保留','Alternate versions · all kept') }} · {{ report[key].length }}</summary>
          <div class="dt-scroll comparisons">
            <div v-for="(item,j) in report[key]" :key="j" class="mt-2">
              <b>{{ item.name }}</b>
              <p v-for="(song,i) in item.songs" :key="i" class="ma-note">{{ i+1 }} · {{ song.title }} · {{ song.artist }} · {{ song.album }}</p>
            </div>
          </div>
        </details>
      </template>
      <PlaylistPreview v-if="groups[0]?.songs.length" :groups="groups" :evidence="evidence" :categories="mode === 'classify'" :disabled="!!progress" />
    </template>
  </section>
</template>

<style scoped>
.modes { margin-bottom:17px; gap:6px }
.modes button { font-size:13px; padding:6px 12px; border-radius:16px }
textarea { display:block; width:100%; resize:vertical; min-height:62px; line-height:1.7 }
details { margin-top:12px; padding:10px 12px; border-radius:10px; background:var(--bg-subtle) }
summary { cursor:pointer; font-weight:550; display:list-item }
.comparisons { max-height:185px }
</style>
