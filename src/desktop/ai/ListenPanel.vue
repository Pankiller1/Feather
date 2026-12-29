<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef } from 'vue';
import { Icon } from '@iconify/vue';
import iconSparkles from '@iconify/icons-tabler/sparkles';
import iconRefresh from '@iconify/icons-tabler/refresh';
import { useI18n } from '@/i18n';
import { useNetworkStore } from '@/stores/network';
import { getCatalog } from '@/services/providers/registry';
import { canUseKugou, getScopeRevision } from '@/services/providers/context';
import { useDesktopText } from '../desktopText';
import type { MixCandidate } from '../smartMixes';
import { useIntelligence } from './service';
import { aiError } from './client';
import { buildListeningPlan, type ListeningPlan } from './listen';
import PlaylistPreview from './PlaylistPreview.vue';

const props = defineProps<{ prompt: string; pool: MixCandidate[] }>();
const tr = useDesktopText();
const { effectiveLocale, t } = useI18n();
const ai = useIntelligence();
const network = useNetworkStore();
const input = ref(props.prompt.slice(0,480));
const field = ref<HTMLTextAreaElement>();
const online = ref(true);
const plan = shallowRef<ListeningPlan>();
const preview = ref<InstanceType<typeof PlaylistPreview>>();
const groups = computed(() => plan.value ? [{ name: plan.value.name, songs: plan.value.songs }] : []);
const status = ref('');
const error = ref('');
const last = ref('');
const samples = computed(() => plan.value ? [
  tr('再安静一点', '再安靜一點', 'Make it calmer'),
  tr('换成女声', '換成女聲', 'Switch to female vocals'),
  tr('保留前五首，其他换一批', '保留前五首，其他換一批', 'Keep the first five, replace the rest'),
] : [
  tr('从收藏里选 45 分钟夜间开车的歌', '從收藏裡選 45 分鐘夜間開車的歌', '45 minutes of my favorites for a night drive'),
  tr('找十首适合雨天听的粤语歌', '找十首適合雨天聽的粵語歌', 'Ten Cantonese songs for a rainy day'),
  tr('半年没听过的歌，歌手不要连播', '半年沒聽過的歌，歌手不要連播', 'Songs I last played over six months ago, alternating artists'),
]);
let ticket = 0;
function cancel() {
  ticket++;
  if (status.value) ai.cancelTool('listen');
  status.value = '';
}
onBeforeUnmount(cancel);
onDeactivated(cancel);
function reset() {
  plan.value = undefined;
  error.value = input.value = last.value = '';
  field.value?.focus();
}
async function generate(regenerate = false) {
  const prompt = input.value.trim();
  if (status.value || (!prompt && !regenerate)) return;
  const id = ++ticket;
  const revision = getScopeRevision();
  const check = () => { if (ticket !== id || revision !== getScopeRevision()) throw new Error('cancelled'); };
  const previous = plan.value;
  const edited = preview.value?.selected[0];
  const catalog = online.value && network.isOnline ? getCatalog() : null;
  const locale = effectiveLocale.value;
  error.value = '';
  status.value = tr('正在理解你的需求…', '正在理解你的需求…', 'Reading your request…');
  try {
    const result = await buildListeningPlan({
      prompt, pool: props.pool, regenerate, check,
      previous: previous && { ...previous, songs: edited?.songs ?? [], name: edited?.name.trim() || previous.name },
      ask: (task, data) => {
        check();
        if (data && typeof data === 'object' && 'tracks' in data) status.value = tr('正在挑选曲目…', '正在挑選曲目…', 'Choosing tracks…');
        return ai.ask('listen', locale, task, data);
      },
      search: catalog ? async keyword => {
        status.value = tr('搜索中 · ', '搜尋中 · ', 'Searching · ') + keyword;
        return (await catalog.searchSongs(keyword, 1, 30)).songs;
      } : undefined,
    });
    check();
    if (!result.songs.length) {
      error.value = result.searchFailed
        ? tr('平台搜索失败，已有曲目里也没有找到匹配项。', '平台搜尋失敗，現有曲目裡也找不到相符項目。', 'Search failed and no known tracks matched.')
        : tr('没有找到符合条件的歌。试试放宽条件，或允许搜索。', '找不到符合條件的歌曲。請放寬條件或允許搜尋。', 'No matches. Try fewer filters or enable search.');
      return;
    }
    plan.value = result;
    if (!regenerate) {
      last.value = prompt;
      input.value = '';
    }
  } catch (e) {
    if (ticket === id) error.value = aiError(e, tr);
  } finally {
    if (ticket === id) status.value = '';
  }
}
function enter(event: KeyboardEvent) {
  if (event.isComposing || event.shiftKey) return;
  event.preventDefault();
  void generate();
}
</script>

<template>
  <section class="ma-panel dt-scroll">
    <div v-if="plan" class="ma-row mb-3">
      <span class="ma-space truncate" :title="last">{{ last }}</span>
      <button class="ma-btn" :disabled="!!status" @click="reset">{{ tr('重新开始','重新開始','Start over') }}</button>
    </div>
    <textarea v-model="input" ref="field" class="ma-field prompt" data-listen-input autofocus :disabled="!!status"
      maxlength="480" :rows="plan ? 2 : 3" @keydown.enter="enter" :aria-label="tr('听歌需求', '聽歌需求', 'Listening request')"
      :placeholder="plan ? tr('继续调整刚才的歌单…','繼續調整剛才的歌單…','Refine this playlist…') :
        tr('想听什么？可以说说场景、时长、歌手或不想听的版本。','想聽什麼？可以說說情境、時長、歌手或不想聽的版本。','Describe a mood, duration, artist or versions to skip.')" />
    <div class="ma-row samples">
      <button v-for="sample in samples" :key="sample" class="ma-btn" :disabled="!!status" @click="input = sample; field?.focus()">{{ sample }}</button>
    </div>
    <div class="ma-row mt-4">
      <label class="ma-label ma-space">
        <input v-model="online" type="checkbox" :disabled="!!status || !network.isOnline" />
        {{ network.isOnline ? tr('允许搜索', '允許搜尋', 'Allow search on') + ' ' + t(canUseKugou() ? 'platforms.kugou' : 'platforms.netease') : tr('已离线', '已離線', 'Offline') }}
      </label>
      <template v-if="status">
        <span role="status" class="truncate">{{ status }}</span>
        <button class="ma-btn" @click="cancel">{{ t('common.cancel') }}</button>
      </template>
      <template v-else>
        <button v-if="plan" class="ma-btn" data-listen-again @click="generate(true)"><Icon :icon="iconRefresh" />{{ tr('换一批', '換一批', 'Try another set') }}</button>
        <button class="ma-btn primary" data-listen-submit :disabled="!input.trim()" @click="generate()">
          <Icon :icon="iconSparkles" width="16" />{{ plan ? tr('调整歌单','調整歌單','Refine') : tr('生成预览','產生預覽','Preview playlist') }}
        </button>
      </template>
    </div>
    <p v-if="!plan" class="ma-note mt-3">
      {{ tr('从本机已有曲目和记录中选歌。AI 会收到需求和筛选条件，匹配风格时还会收到最多 100 首候选的歌名、歌手和专辑信息。', '從本機現有曲目和記錄中選歌。AI 會收到需求和篩選條件，配對風格時還會收到最多 100 首候選的歌名、歌手和專輯資訊。', 'Uses tracks and history known on this device. AI gets your request and filters, plus up to 100 titles, artists and albums for style matching.') }}
    </p>
    <p v-else class="ma-note mt-3">
      {{ plan.searched ? tr('已结合平台搜索', '已結合平台搜尋', 'Includes catalog search') : tr('从已有曲目中挑选', '從現有曲目中挑選', 'From known tracks') }}
      <template v-if="plan.rules.minutes"> · {{ tr('目标时长约', '目標時長約', 'Target') }} {{ plan.rules.minutes }} {{ tr('分钟', '分鐘', 'min') }}</template>
      <template v-if="plan.rules.count && plan.rules.count > plan.songs.length"> · {{ tr('匹配曲目少于目标数量', '符合的曲目少於目標數量', 'Fewer matches than requested') }}</template>
      <template v-if="plan.searchFailed"> · {{ tr('部分搜索失败', '部分搜尋失敗', 'Some searches failed') }}</template>
    </p>
    <p v-if="error" role="alert" class="ma-status">{{ error }}</p>
    <PlaylistPreview v-if="plan" ref="preview" :groups="groups" :disabled="!!status" />
  </section>
</template>

<style scoped>
.ma-panel .prompt { display:block; font-size:15px; padding:13px 14px; resize:vertical; width:100%; line-height:1.65; min-height:70px; border-radius:14px }
.samples { margin-top:10px; gap:7px }
.samples .ma-btn { font-size:12px; font-weight:450; color:var(--text-secondary); white-space:normal; text-align:left; border-radius:15px; padding:6px 11px }
.samples .ma-btn:hover { color:var(--accent) }
</style>
