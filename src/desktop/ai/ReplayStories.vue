<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconSparkles from '@iconify/icons-tabler/sparkles';
import { useI18n } from '@/i18n';
import { useStatsStore } from '@/stores/stats';
import { useMonthlyReplayStore, replayMonthLabel } from '@/stores/monthlyReplay';
import { formatLocalDate } from '@/utils/date';
import { listAvailableMonthKeys } from '@/utils/monthlyReport';
import { useDesktopText } from '../desktopText';
import type { useReplayCatalog } from '../useReplayCatalog';
import DesktopSegmentedGlider from '../components/DesktopSegmentedGlider.vue';
import { useIntelligence } from './service';
import { aiError } from './client';
import { parseReading, readingInput, readingTask, type Edition } from './reading';
import { saveIssue } from './poster';

const props = defineProps<{ catalog: ReturnType<typeof useReplayCatalog> }>();
const tr = useDesktopText();
const { effectiveLocale } = useI18n();
const ai = useIntelligence();
const stats = useStatsStore();
const clock = useMonthlyReplayStore();
const echoLabel = computed(() => tr('昨日回响', '昨日回響', 'Echoes'));
const magazineLabel = computed(() => tr('音乐杂志', '音樂雜誌', 'Music magazine'));
const tabs = computed(() => [
  ...(ai.settings.echo ? [{ id: 'echo', label: echoLabel.value }] : []),
  ...(ai.settings.magazine ? [{ id: 'magazine', label: magazineLabel.value }] : []),
]);
const tab = ref(tabs.value[0].id);
const question = ref('');
const notice = ref('');
const selected = ref('');
const echo = computed(() => tab.value === 'echo');
const weekly = computed(() => 'week:' + formatLocalDate(clock.now));
const months = computed(() => listAvailableMonthKeys(stats.monthly, clock.now).filter(m => stats.monthly[m]?.plays));
const editions = computed(() => {
  const monthly = months.value.map(m => ({ id: 'month:' + m, label: replayMonthLabel(m, effectiveLocale.value) }));
  if (echo.value) return [{ id: 'echo:', label: tr('本机回忆', '本機回憶', 'On this device') }, ...monthly];
  const annual = [...new Set(months.value.map(m => m.slice(0, 4)))].map(y => ({
    id: 'year:' + y, label: y + tr(' 年刊', ' 年刊', ' Annual'),
  }));
  const options = [{ id: weekly.value, label: tr('近 7 天 · 周刊', '近 7 天 · 週刊', 'Last 7 days · Weekly') }, ...monthly, ...annual];
  for (const key of Object.keys(ai.archive.issues).sort().reverse()) {
    if (!options.some(item => item.id === key)) options.push({ id: key, label: ai.archive.issues[key].period });
  }
  return options;
});
const period = computed(() => editions.value.find(i => i.id === selected.value)?.id || editions.value[0].id);
const story = computed(() => {
  if (!echo.value) return ai.archive.issues[period.value];
  const item = ai.archive.echo;
  if (!item) return;
  const month = item.period.length === 7 ? item.period : '';
  return month === period.value.split(':')[1] ? item : undefined;
});
const archived = computed(() => !echo.value && !!story.value &&
  (period.value.startsWith('week:') ? period.value !== weekly.value :
    !months.value.some(m => m.startsWith(period.value.split(':')[1]))));
const busy = computed(() => !!ai.busy[echo.value ? 'echo' : 'magazine']);
const suggestions = computed(() => [
  tr('有哪些歌很久没听了？', '有哪些歌很久沒聽了？', 'Which songs have I neglected?'),
  tr('我夜里常听谁？', '我夜裡常聽誰？', 'Who did I play at night?'),
  tr('最近几个月口味有什么变化？', '最近幾個月口味有什麼變化？', 'How has my taste changed?'),
]);
watch([tab, () => stats.archiveScope], () => { selected.value = ''; question.value = ''; notice.value = ''; });
watch([tab, () => ai.archive.echo], () => {
  const last = ai.archive.echo?.period;
  if (echo.value && !selected.value && last && months.value.includes(last)) selected.value = 'month:' + last;
}, { immediate: true });
watch(period, () => { notice.value = ''; });

async function create() {
  const key = period.value;
  const [kind, value] = key.split(':');
  const isEcho = echo.value;
  const context = readingInput(isEcho ? 'echo' : kind as Edition, value, stats.listenedTracks,
    stats.monthly, clock.now, isEcho ? question.value || tr('挑一首值得重听的歌', '挑一首值得重聽的歌', 'Find a track to revisit') : '');
  if (!context.tracks.length) {
    notice.value = tr('这段时间还没有可回顾的歌曲，试试其他月份。', '這段時間還沒有可回顧的歌曲，試試其他月份。', 'No tracks for this period. Try another month.');
    return;
  }
  notice.value = '';
  try {
    await ai.generate(isEcho ? 'echo' : 'magazine', effectiveLocale.value, readingTask, context.input, (archive, raw) => {
      const reading = parseReading(raw, context);
      return isEcho ? { ...archive, echo: reading } : { ...archive, issues: { ...archive.issues, [key]: reading } };
    }, key);
  } catch (error) { if (key === period.value) notice.value = aiError(error, tr); }
}

async function exportPoster() {
  if (!story.value) return;
  try {
    await saveIssue(story.value);
    notice.value = tr('已导出本期封面海报', '已匯出本期封面海報', 'Cover poster exported.');
  } catch { notice.value = tr('无法保存海报', '無法儲存海報', 'Could not export the poster.'); }
}
</script>

<template>
  <section class="stories" data-ai-stories>
    <div class="toolbar">
      <DesktopSegmentedGlider v-if="tabs.length > 1" v-model="tab" :options="tabs" />
      <h2 v-else>{{ tabs[0].label }}</h2>
      <select v-model="selected" :disabled="busy" :aria-label="tr('回顾时间', '回顧時間', 'Listening period')">
        <option v-for="(item,i) in editions" :key="item.id" :value="i ? item.id : ''">{{ item.label }}</option>
      </select>
      <button v-if="!echo && story" class="outline" @click="exportPoster">{{ tr('导出封面', '匯出封面', 'Export cover') }}</button>
    </div>
    <article v-if="story" class="spread" :class="{ echo }">
      <div class="cover">
        <div class="masthead">FEATHER <span>{{ echo ? 'ECHOES' : 'MAGAZINE' }}</span></div>
        <div class="rule">{{ story.period }} · {{ story.plays }} {{ tr('次播放', '次播放', 'plays') }}</div>
        <h2>{{ story.title }}</h2>
        <div class="words">{{ story.keywords.join('  /  ') }}</div>
      </div>
      <div class="copy">
        <div class="caption">AI · {{ echo ? story.question : magazineLabel }}</div>
        <h3>{{ story.lead }}</h3>
        <p>{{ story.body }}</p>
        <p>{{ story.closing }}</p>
        <div class="picks">
          <button v-for="track in story.picks" :key="track.key" :title="track.title + ' · ' + track.artist"
            @click="props.catalog.play(track)">
            <Icon :icon="iconPlay" class="w-3.5 h-3.5 shrink-0" />
            <strong class="truncate">{{ track.title }}</strong><span class="truncate">{{ track.artist }}</span>
            <small>× {{ track.count }}</small>
          </button>
        </div>
      </div>
    </article>
    <template v-if="!archived">
      <div v-if="echo && period === 'echo:'" class="prompts">
        <button v-for="q in suggestions" :key="q" @click="question = q">{{ q }}</button>
      </div>
      <form class="ask" @submit.prevent="create">
        <input v-if="echo" v-model="question" maxlength="240" :disabled="busy"
          :aria-label="echoLabel" :placeholder="tr('问问你的听歌记录，或留空让 AI 选一首旧歌', '詢問聆聽記錄，或留空讓 AI 選一首舊歌', 'Ask about your listening history or leave blank for a pick')" />
        <span v-else>{{ story ? tr('更新会替换本期内容。', '更新會取代本期內容。', 'Updating replaces this issue.') :
          tr('把这段时间听过的歌编成一期音乐杂志。', '把這段時間聽過的歌編成一期音樂雜誌。', 'Turn your listening history into a personal issue.') }}</span>
        <button type="submit" class="generate" :disabled="busy" data-ai-generate>
          <Icon :icon="iconSparkles" class="w-4 h-4" />
          {{ busy ? tr('撰写中…', '撰寫中…', 'Writing…') : echo ? tr('寻找回响', '尋找回響', 'Explore') :
            story ? tr('更新本期', '更新本期', 'Update issue') : tr('生成本期', '生成本期', 'Create issue') }}
        </button>
      </form>
      <small>{{ tr('点击后会向模型发送问题、歌曲与歌手名称、播放统计和日期，最多 24 首。', '點擊後會向模型傳送問題、歌曲與歌手名稱、播放統計及日期，最多 24 首。', 'On request, shares your question, titles, artists, counts and dates for up to 24 tracks.') }}</small>
    </template>
    <div role="status" v-if="notice">{{ notice }}</div>
  </section>
</template>

<style scoped>
.stories { padding:18px 20px; border-radius:var(--dt-radius-card); background:var(--dt-glass-card-bg); border:1px solid var(--dt-panel-border); color:var(--text-primary); container-type:inline-size; font-size:13px }
.toolbar,.prompts,.ask,.picks button,.generate { display:flex; align-items:center; gap:10px }
.toolbar,.prompts { flex-wrap:wrap }
.toolbar { margin-bottom:15px }
.toolbar select { margin-left:auto }
.toolbar h2 { font-size:17px; font-weight:650 }
button,select { cursor:pointer; color:inherit; font-size:12px }
select,.outline,input,.prompts button { background:var(--bg-subtle); padding:7px 12px; border-radius:10px; border:1px solid var(--dt-hairline) }
input,.ask span { flex:1; min-width:0; user-select:text }
input { padding:10px 14px; font-size:13px }
.prompts { gap:7px; margin-bottom:11px }
.prompts button { color:var(--text-secondary); background:transparent; border-radius:18px; padding:5px 10px }
.prompts button:hover,.outline:hover,.picks button:hover { background:var(--dt-selected-row); color:var(--text-primary) }
.generate { background:var(--accent); color:var(--accent-fg); font-weight:600; border:0; border-radius:20px; padding:10px 18px; gap:6px; white-space:nowrap }
.generate:disabled { opacity:.65 }
small,.caption,.picks span { color:var(--text-secondary); font-size:12px }
.stories > small { display:block; margin-top:9px; line-height:1.55 }
[role=status] { color:var(--accent); margin-top:8px }
.spread { display:grid; grid-template-columns:minmax(225px,34%) minmax(0,1fr); gap:clamp(18px,3cqw,42px); margin:6px 0 18px; align-items:center; user-select:text }
.cover { position:relative; isolation:isolate; display:flex; flex-direction:column; align-self:stretch; min-height:265px; overflow:hidden; padding:21px; border-radius:12px; background:linear-gradient(145deg,#942230,#d14b2d); color:#fff5da }
.cover::before { position:absolute; content:''; z-index:-1; width:114%; aspect-ratio:1; border-radius:50%; background:repeating-radial-gradient(circle at center,transparent 0 6px,#ffe2a633 6.3px 7px); right:-43%; bottom:-38% }
.echo .cover { background:linear-gradient(148deg,#19264b,#604877); color:#f7ebdf }
.masthead { font-weight:850; letter-spacing:-.03em; font-size:20px; display:flex; align-items:baseline; justify-content:space-between; border-bottom:1px solid #fff8; padding-bottom:6px }
.masthead span,.words,.rule { font:600 10px/1.55 ui-monospace,monospace; letter-spacing:.06em }
.rule { margin-top:6px }
.cover h2 { font-size:clamp(24px,3cqw,39px); margin:auto 0 18px; padding-top:26px; font-weight:750; line-height:1.2; letter-spacing:-.02em; overflow-wrap:anywhere }
.copy { overflow-wrap:anywhere }
.copy h3 { font-weight:650; font-size:16px; line-height:1.55; margin:7px 0 }
.copy p { margin:5px 0; line-height:1.7; color:var(--text-secondary) }
.picks { margin-top:13px; display:grid; gap:3px }
.picks button { border-radius:8px; background:var(--bg-subtle); padding:7px 10px; min-width:0 }
.picks svg { color:var(--accent) }
.picks small { margin-left:auto; white-space:nowrap }
@container (max-width:580px) { .spread { grid-template-columns:1fr } .cover { min-height:200px } }
</style>
