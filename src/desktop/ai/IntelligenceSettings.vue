<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { isDesktopRuntime } from '@/platform/runtime';
import { useDesktopText } from '../desktopText';
import { useIntelligence } from './service';
import { aiError, defaults, providerFor, type Feature } from './client';
import ModelPicker from './ModelPicker.vue';
import { resolveModelId, type ModelOption } from './modelCatalog';

const ai = useIntelligence();
const tr = useDesktopText();
const form = ref({ ...ai.settings });
const entered = ref('');
const remove = ref(false);
const busy = ref('');
const message = ref('');
const failed = ref(false);
const confirmClear = ref(false);
const savedKey = computed(() => ai.hasKey && !remove.value && form.value.base === ai.settings.base);
const provider = ref(providerFor(form.value.base));
const custom = computed(() => provider.value === 'custom');
const models = shallowRef<ModelOption[]>([]);
const loading = ref(false);
const notice = ref('');
let request = 0;

function resetModels() {
  request++;
  models.value = [];
  notice.value = '';
  loading.value = false;
}
onBeforeUnmount(resetModels);

async function loadModels(refresh = false) {
  if (!ai.ready || loading.value || !form.value.base) return;
  const id = ++request;
  loading.value = true;
  notice.value = '';
  try {
    const catalog = await ai.listModels(form.value.base, entered.value, remove.value && !entered.value, refresh);
    if (request !== id) return;
    models.value = catalog.models;
    if (catalog.stale) notice.value = tr('刷新失败，正在使用缓存列表', '重新整理失敗，正在使用快取清單', 'Refresh failed. Showing cached models.');
    else if (!models.value.length) notice.value = tr('未找到聊天模型，可手动输入 ID', '找不到聊天模型，可手動輸入 ID', 'No chat models found. Enter an ID manually.');
  } catch (error) {
    if (request !== id) return;
    const reason = error instanceof Error ? error.message : '';
    if (reason === 'address') notice.value = aiError(error, tr);
    else if (reason === 'catalog-key') notice.value = tr('请填写或检查 API Key 后刷新列表', '請輸入或檢查 API Key 後重新整理清單', 'Enter or check your API key, then refresh.');
    else notice.value = tr('无法获取列表，可刷新或手动输入 ID', '無法取得清單，可重新整理或手動輸入 ID', 'Could not load models. Refresh or enter an ID manually.');
  } finally {
    if (request === id) loading.value = false;
  }
}
watch(() => ai.settings, config => {
  // A switch save must not replace the user's connection draft.
  if (busy.value === 'switch') return;
  form.value = { ...config };
  provider.value = providerFor(config.base);
}, { flush: 'sync' });
// Don't request a partially typed URL or send an unfinished API key.
watch(() => form.value.base, resetModels, { flush: 'sync' });
watch([() => ai.ready, () => form.value.enabled, provider], () => {
  if (!form.value.enabled) resetModels();
  else void loadModels();
}, { immediate: true });
function loadCustom() {
  if (custom.value && form.value.enabled) void loadModels();
}
function setModel(value: string) {
  form.value.model = value;
  message.value = '';
}
const features = computed(() => [
  { id: 'listen', name: tr('一句话听歌', '一句話聽歌', 'Describe a playlist'), tip: tr('在搜索框描述想听的音乐，预览后播放或保存', '在搜尋框描述想聽的音樂，預覽後播放或儲存', 'Describe music in Search, then preview, play or save it.') },
  { id: 'organizer', name: tr('AI 歌单整理师', 'AI 歌單整理師', 'Playlist organizer'), tip: tr('从智能歌单或歌单详情按曲风分类、查重或导入文字歌单', '從智慧型播放列表或歌單詳情依曲風分類、查重或匯入文字歌單', 'Group tracks by genre, check duplicates or import a list from text in Smart Playlists or a playlist page.') },
  { id: 'director', name: tr('AI 舞台导演', 'AI 舞台導演', 'Stage director'), tip: tr('从沉浸舞台的星光按钮编排本曲灯光', '從沉浸舞台的星光按鈕編排本曲燈光', 'Use the sparkle button on the immersive stage.') },
  { id: 'echo', name: tr('昨日回响', '昨日回響', 'Echoes'), tip: tr('在首页与 Replay 回看听歌记录', '在首頁與 Replay 回看聆聽記錄', 'Revisit your listening history in Home and Replay.') },
  { id: 'magazine', name: tr('音乐杂志', '音樂雜誌', 'Music magazine'), tip: tr('在 Replay 生成周刊、月刊和年刊', '在 Replay 生成週刊、月刊及年刊', 'Create weekly, monthly and yearly editions in Replay.') },
] as const);
function changeProvider() {
  const previous = providerFor(ai.settings.base) === provider.value ? ai.settings : null;
  form.value.base = previous?.base ?? (custom.value ? '' : defaults.base);
  form.value.model = previous?.model ?? (custom.value ? '' : defaults.model);
  entered.value = '';
  message.value = '';
}
async function saveSwitch(field: Feature | 'enabled' | 'lyrics') {
  const checked = form.value[field];
  if (checked === ai.settings[field]) return;
  // Never activate the previous provider while the user is configuring a new one.
  if (field === 'enabled' && checked && (form.value.base !== ai.settings.base ||
      form.value.model !== ai.settings.model || entered.value || remove.value)) return;
  busy.value = 'switch';
  failed.value = false;
  try {
    await ai.setSwitch(field, checked);
  } catch (error) {
    // First-time setup still needs the API key and an explicit save.
    if (field === 'enabled' && checked && error instanceof Error && error.message === 'key') return;
    form.value[field] = ai.settings[field];
    message.value = aiError(error, tr);
    failed.value = true;
  } finally { busy.value = ''; }
}
async function run(action: 'save' | 'test' | 'clear') {
  if (busy.value) return;
  if (action !== 'clear') form.value.model = resolveModelId(models.value, form.value.model);
  busy.value = action;
  failed.value = false;
  message.value = '';
  try {
    if (action === 'test') {
      await ai.test(form.value, entered.value, remove.value && !entered.value);
      message.value = tr('连接成功，模型已返回有效结果', '連線成功，模型已傳回有效結果', 'Connected. Valid model response.');
    } else if (action === 'save') {
      await ai.save(form.value, entered.value, remove.value && !entered.value);
      entered.value = '';
      remove.value = false;
      message.value = tr('已保存', '已儲存', 'Saved');
    } else {
      await ai.clear();
      confirmClear.value = false;
      message.value = tr('已清除本账号生成记录', '已清除本帳號生成記錄', 'Cleared creations for this account.');
    }
  } catch (error) {
    message.value = aiError(error, tr);
    failed.value = true;
  } finally { busy.value = ''; }
}
</script>

<template>
  <form class="preferences" @submit.prevent="run('save')" @input="message = ''">
    <h2>{{ tr('智能服务', '智慧服務', 'AI services') }}</h2>
    <fieldset :disabled="!ai.ready || !!busy">
      <div class="group">
        <label class="line">
          <span>{{ tr('启用 AI 功能', '啟用 AI 功能', 'Enable AI features') }}
            <small v-if="form.enabled && !ai.settings.enabled && !busy">{{ tr('请完成服务配置并保存以启用 AI', '請完成服務設定並儲存以啟用 AI', 'Save your service configuration to enable AI.') }}</small>
          </span>
          <input type="checkbox" role="switch" v-model="form.enabled" @change="saveSwitch('enabled')" data-ai-enable />
        </label>
        <label class="line">{{ tr('服务商', '服務商', 'Provider') }}
          <select v-model="provider" @change="changeProvider">
            <option value="go">{{ tr('OpenCode Go · 订阅', 'OpenCode Go · 訂閱', 'OpenCode Go · Subscription') }}</option>
            <option value="custom">{{ tr('自定义 · OpenAI 兼容', '自訂 · OpenAI 相容', 'Custom · OpenAI compatible') }}</option>
          </select>
        </label>
        <label class="line">Base URL
          <input v-model.trim="form.base" :readonly="!custom" @input="entered = ''" @change="loadCustom" type="url" spellcheck="false" placeholder="https://…/v1" />
        </label>
        <div class="line">
          <span>{{ tr('模型', '模型', 'Model') }}<small>{{ tr('搜索或手动输入 ID', '搜尋或手動輸入 ID', 'Search or enter an ID') }}</small></span>
          <ModelPicker :key="form.base" :model-value="form.model" :options="models" :loading="loading" :notice="notice"
            @update:model-value="setModel" @refresh="loadModels(true)" @open="!models.length && !notice && loadModels()" />
        </div>
        <label class="line">API Key
          <span class="key">
            <input type="password" v-model="entered" autocomplete="new-password" spellcheck="false"
              @input="custom && resetModels()" @change="loadCustom"
              :placeholder="savedKey ? tr('已保存，留空沿用', '已儲存，留空沿用', 'Saved · leave blank to keep') : custom ? tr('本地服务可留空', '本機服務可留空', 'Optional for local services') : 'OpenCode API Key'" />
            <button v-if="savedKey || remove" type="button" @click.prevent="remove = !remove; if (remove) form.enabled = false; entered = ''; message = ''; if (custom) resetModels()">
              {{ remove ? tr('撤销', '復原', 'Undo') : tr('移除', '移除', 'Remove') }}
            </button>
          </span>
        </label>
        <p v-if="provider === 'go'">
          {{ tr('列表来自 Go 公开目录，可用模型取决于工作区权限。Go 主要面向编程助手，可能限制其他客户端。', '清單來自 Go 公開目錄，可用模型取決於工作區權限。Go 主要供程式設計助手使用，可能限制其他用戶端。', 'The public Go list may include models outside your workspace permissions. Go is designed for coding agents and may restrict other clients.') }}
        </p>
        <p v-if="ai.hasKey && !remove && !savedKey && !entered">
          {{ tr('服务地址已更改，请重新填写 API Key。', '服務位址已變更，請重新輸入 API Key。', 'The endpoint changed. Enter your API key again.') }}
        </p>
        <p>{{ isDesktopRuntime() ? tr('密钥在本机加密保存，不随设置备份。', '金鑰在本機加密儲存，不隨設定備份。', 'Key encrypted locally and excluded from backups.') : tr('浏览器预览仅在本次会话保留密钥。', '瀏覽器預覽僅在本次工作階段保留金鑰。', 'Browser preview keeps the key in memory only.') }}
          {{ tr('使用 Chat Completions。测试和生成可能产生费用。', '使用 Chat Completions。測試及生成可能產生費用。', 'Uses Chat Completions. Tests and generation may incur charges.') }}</p>
      </div>
      <div class="actions">
        <button v-if="ai.cacheSize" type="button" @click="confirmClear ? run('clear') : confirmClear = true">
          {{ confirmClear ? tr('确认清除生成记录', '確認清除生成記錄', 'Confirm deletion') : tr('清除生成记录', '清除生成記錄', 'Clear creations') + ' · ' + ai.cacheSize }}
        </button>
        <span role="status" :class="{ failed }">{{ message }}</span>
        <button type="button" data-ai-test @click="run('test')">{{ busy === 'test' ? '…' : tr('测试连接', '測試連線', 'Test connection') }}</button>
        <button type="submit" class="primary">{{ tr('保存', '儲存', 'Save') }}</button>
      </div>
      <div class="group">
        <label class="line" v-for="item in features" :key="item.id">
          <span>{{ item.name }}<small>{{ item.tip }}</small></span>
          <input type="checkbox" role="switch" v-model="form[item.id]" @change="saveSwitch(item.id)" />
        </label>
        <label class="line">
          <span>{{ tr('允许舞台导演使用歌词正文', '允許舞台導演使用歌詞正文', 'Include lyrics in stage direction') }}</span>
          <input type="checkbox" role="switch" v-model="form.lyrics" @change="saveSwitch('lyrics')" />
        </label>
        <p>{{ tr('主动使用时，按功能发送你的需求、粘贴的文字、必要的曲目信息、歌词时间或所选听歌摘要。不会向 AI 发送音频、封面文件或播放地址。', '主動使用時，依功能傳送你的需求、貼上的文字、必要的曲目資訊、歌詞時間或所選聆聽摘要。不會向 AI 傳送音訊、封面檔案或播放位址。', 'On request, the selected tool sends your prompt, pasted text, relevant track details, lyric timing or selected listening summaries. Audio, artwork and playback URLs are excluded.') }}</p>
      </div>
    </fieldset>
  </form>
</template>

<style scoped>
.preferences { color:var(--text-primary); font-size:13px }
h2 { font-size:15px; margin:0 0 12px; font-weight:650 }
fieldset { border:0; padding:0; min-width:0; display:grid; gap:16px }
.group { border-radius:16px; border:1px solid var(--dt-panel-border); background:var(--dt-glass-card-bg); padding:0 18px }
.line,.actions,.key { display:flex; align-items:center; gap:12px }
.line { min-height:48px; justify-content:space-between; padding:10px 0; border-bottom:1px solid var(--dt-hairline); font-weight:550 }
.line > input:not([type=checkbox]),select,.key,.model-picker { width: min(68%,480px) }
input:not([type=checkbox]),select { background:var(--bg-subtle); color:inherit; border:1px solid var(--dt-hairline); border-radius:9px; padding:7px 10px; min-width:0; font:inherit; font-weight:400; user-select:text }
.key input { flex:1 }
input[type=checkbox] { appearance:none; margin:0; background:#8885; border-radius:20px; width:35px; height:21px; flex:none; cursor:pointer }
input[type=checkbox]::after { content:""; display:block; margin:2px; width:17px; height:17px; border-radius:50%; background:white; box-shadow:0 1px 3px #0003 }
input:checked { background:var(--accent) }
input:checked::after { transform:translateX(14px) }
small,p,.actions span { font-size:12px; font-weight:400; color:var(--text-secondary); line-height:1.6 }
small { display:block; margin-top:2px }
p { margin:12px 0 }
.actions { flex-wrap:wrap; padding:0 4px }
.actions span { flex:1; min-width:160px; overflow-wrap:anywhere }
.actions .failed { color:#e54b54 }
button { cursor:pointer; border-radius:10px; background:var(--bg-subtle); color:inherit; font-weight:600; padding:8px 14px; border:1px solid var(--dt-hairline) }
button.primary { color:var(--accent-fg); background:var(--accent) }
button:hover { filter:brightness(.92) }
fieldset:disabled { opacity:.65 }
</style>
