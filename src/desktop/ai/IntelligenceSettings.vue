<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { isDesktopRuntime } from '@/platform/runtime';
import { useDesktopText } from '../desktopText';
import { useIntelligence } from './service';
import { aiError, defaults, OPENCODE_URL } from './client';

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
const custom = ref(form.value.base !== OPENCODE_URL);
watch(() => ai.settings, config => {
  form.value = { ...config };
  custom.value = config.base !== OPENCODE_URL;
});
const features = computed(() => [
  { id: 'director', name: tr('AI 舞台导演', 'AI 舞台導演', 'Stage director'), tip: tr('从沉浸舞台的星光按钮编排本曲灯光', '從沉浸舞台的星光按鈕編排本曲燈光', 'Use the sparkle button on the immersive stage.') },
  { id: 'echo', name: tr('昨日回响', '昨日回響', 'Echoes'), tip: tr('在首页与 Replay 回看听歌记录', '在首頁與 Replay 回看聆聽記錄', 'Revisit your listening history in Home and Replay.') },
  { id: 'magazine', name: tr('音乐杂志', '音樂雜誌', 'Music magazine'), tip: tr('在 Replay 生成周刊、月刊和年刊', '在 Replay 生成週刊、月刊及年刊', 'Create weekly, monthly and yearly editions in Replay.') },
] as const);
function provider(event: Event) {
  custom.value = (event.target as HTMLSelectElement).value === 'custom';
  form.value.base = custom.value ? '' : OPENCODE_URL;
  form.value.model = custom.value ? '' : defaults.model;
  entered.value = '';
}
async function run(action: 'save' | 'test' | 'clear') {
  if (busy.value) return;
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
        <label class="line"><span>{{ tr('启用 AI 功能', '啟用 AI 功能', 'Enable AI features') }}</span>
          <input type="checkbox" role="switch" v-model="form.enabled" data-ai-enable />
        </label>
        <label class="line">{{ tr('服务商', '服務商', 'Provider') }}
          <select :value="custom ? 'custom' : 'opencode'" @change="provider">
            <option value="opencode">OpenCode</option>
            <option value="custom">{{ tr('自定义 · OpenAI 兼容', '自訂 · OpenAI 相容', 'Custom · OpenAI compatible') }}</option>
          </select>
        </label>
        <label class="line">Base URL
          <input v-model.trim="form.base" :readonly="!custom" @input="entered = ''" type="url" spellcheck="false" placeholder="https://…/v1" />
        </label>
        <label class="line">{{ tr('模型 ID', '模型 ID', 'Model ID') }}<input v-model.trim="form.model" dir="ltr" spellcheck="false" /></label>
        <label class="line">API Key
          <span class="key">
            <input type="password" v-model="entered" autocomplete="new-password" spellcheck="false"
              :placeholder="savedKey ? tr('已保存，留空沿用', '已儲存，留空沿用', 'Saved · leave blank to keep') : custom ? tr('本地服务可留空', '本機服務可留空', 'Optional for local services') : 'OpenCode API Key'" />
            <button v-if="ai.hasKey" type="button" @click.prevent="remove = !remove; if (remove) form.enabled = false; entered = ''; message = ''">
              {{ remove ? tr('撤销', '復原', 'Undo') : tr('移除', '移除', 'Remove') }}
            </button>
          </span>
        </label>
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
          <input type="checkbox" role="switch" v-model="form[item.id]" />
        </label>
        <label class="line">
          <span>{{ tr('允许舞台导演使用歌词正文', '允許舞台導演使用歌詞正文', 'Include lyrics in stage direction') }}</span>
          <input type="checkbox" role="switch" v-model="form.lyrics" />
        </label>
        <p>{{ tr('仅在你点击生成时发送曲目信息和歌词时间，或所选范围的听歌摘要与问题。音频、封面文件和播放地址留在本机。', '僅在你點擊生成時傳送曲目資訊和歌詞時間，或所選範圍的聆聽摘要與問題。音訊、封面檔案和播放位址留在本機。', 'On request only, sends track details and timing, or selected listening summaries and questions. Audio, artwork and playback URLs stay local.') }}</p>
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
.line > input:not([type=checkbox]),select,.key { width: min(68%,480px) }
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
.actions span { flex:1 }
.actions .failed { color:#e54b54 }
button { cursor:pointer; border-radius:10px; background:var(--bg-subtle); color:inherit; font-weight:600; padding:8px 14px; border:1px solid var(--dt-hairline) }
button.primary { color:var(--accent-fg); background:var(--accent) }
button:hover { filter:brightness(.92) }
fieldset:disabled { opacity:.65 }
</style>
