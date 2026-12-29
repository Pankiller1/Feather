<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconCheck from '@iconify/icons-tabler/check';
import iconChevron from '@iconify/icons-tabler/chevron-down';
import iconRefresh from '@iconify/icons-tabler/refresh';
import { useDesktopText } from '../desktopText';
import { resolveModelId, searchModels, type ModelOption } from './modelCatalog';

const props = defineProps<{
  modelValue: string; options: ModelOption[]; loading: boolean; notice: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string]; refresh: []; open: [] }>();
const tr = useDesktopText();
const listId = useId();
const field = ref<HTMLInputElement>();
const list = ref<HTMLElement>();
const open = ref(false);
const above = ref(false);
const draft = ref('');
const editing = ref(false);
const index = ref(-1);
const selected = computed(() => props.options.find(m => m.id === props.modelValue));
const matches = computed(() => searchModels(props.options, editing.value ? draft.value : ''));
const manual = computed(() => draft.value.trim());
const canUseId = computed(() => editing.value && !!manual.value && !/\s/.test(manual.value) &&
  manual.value.length <= 180 && !matches.value.some(m => m.id === manual.value));
const label = computed(() => tr('模型名称或 ID', '模型名稱或 ID', 'Model name or ID'));
const refreshLabel = computed(() => tr('刷新模型列表', '重新整理模型清單', 'Refresh model list'));
const value = computed({
  get: () => open.value ? draft.value : selected.value?.name ?? props.modelValue,
  set: (text: string) => {
    draft.value = text;
    editing.value = true;
    show();
  },
});

function show() {
  if (open.value) return;
  open.value = true;
  if (!editing.value) draft.value = props.modelValue;
  const rect = field.value!.getBoundingClientRect();
  above.value = window.innerHeight - rect.bottom < 340 && rect.top > 292;
  emit('open');
  if (!editing.value) nextTick(() => field.value?.select());
}
function close(commit: boolean) {
  if (!open.value) return;
  if (commit && editing.value) {
    const id = resolveModelId(props.options, draft.value);
    // Don't silently replace the current model with a partial search on blur.
    // The explicit manual option is available even when the ID matches a prefix.
    if (!matches.value.length || id !== manual.value || matches.value.some(m => m.id === id)) {
      emit('update:modelValue', id);
    }
  }
  open.value = false;
  editing.value = false;
  index.value = -1;
}
function choose(id: string) {
  emit('update:modelValue', id);
  close(false);
  field.value?.blur();
}
function toggle() {
  if (open.value) { close(false); field.value?.blur(); }
  else { field.value?.focus(); show(); }
}
function highlight(i: number) {
  index.value = i;
  nextTick(() => {
    const box = list.value;
    const row = box?.children[i] as HTMLElement | undefined;
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
    }
  });
}
watch([open, matches], () => {
  if (!open.value) return;
  const exact = matches.value.findIndex(m => m.id === (editing.value ? manual.value : props.modelValue));
  highlight(exact >= 0 ? exact : editing.value && matches.value.length ? 0 : -1);
  if (list.value) list.value.scrollTop = 0;
});
function keydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  if (!['ArrowDown', 'ArrowUp', 'Escape', 'Enter'].includes(event.key)) return;
  if (event.key === 'Escape' && !open.value) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === 'Escape') { close(false); field.value?.blur(); return; }
  if (event.key === 'Enter') {
    const item = matches.value[index.value];
    if (open.value && item) choose(item.id);
    else { close(true); field.value?.blur(); }
    return;
  }
  show();
  const size = matches.value.length;
  if (size) highlight(event.key === 'ArrowDown' ? (index.value + 1) % size : index.value <= 0 ? size - 1 : index.value - 1);
}
</script>

<template>
  <div class="model-picker">
    <div class="model-tools">
      <div class="combobox">
        <input ref="field" v-model="value" type="text" role="combobox" autocomplete="off" spellcheck="false"
          :aria-label="label" :aria-controls="listId" :aria-expanded="open" aria-autocomplete="list"
          :aria-activedescendant="open && index >= 0 ? listId + '-' + index : undefined"
          :placeholder="tr('搜索模型或输入 ID', '搜尋模型或輸入 ID', 'Search models or enter an ID')"
          :title="modelValue" @focus="show" @mousedown="!open && ($event.preventDefault(), field?.focus())"
          @click="show" @keydown="keydown" @blur="close(true)" />
        <button type="button" class="arrow" tabindex="-1" :aria-label="label" @mousedown.prevent @click="toggle">
          <Icon :icon="iconChevron" width="16" />
        </button>
        <div v-if="open" class="options dt-popover" :class="{ above }" @mousedown.prevent>
          <div ref="list" :id="listId" role="listbox" :aria-label="label" class="rows dt-scroll">
            <div v-for="(item,i) in matches" :id="listId + '-' + i" :key="item.id"
              role="option" :aria-selected="item.id === modelValue" :class="{ active: i === index }"
              :title="item.name + ' · ' + item.id" @mousemove="index = i" @click="choose(item.id)">
              <div>
                <strong>{{ item.name }}</strong>
                <small v-if="item.name !== item.id">{{ item.id }}</small>
              </div>
              <Icon v-if="item.id === modelValue" :icon="iconCheck" width="16" />
            </div>
          </div>
          <div v-if="!matches.length" class="hint">
            {{ loading ? tr('正在获取模型…', '正在取得模型…', 'Loading models…') :
              options.length ? tr('没有匹配的模型', '沒有符合的模型', 'No matching models') :
              tr('可直接输入模型 ID', '可直接輸入模型 ID', 'Enter a model ID manually') }}
          </div>
          <button v-if="canUseId" type="button" class="manual" tabindex="-1" @click="choose(manual)">
            {{ tr('使用手动输入的 ID', '使用手動輸入的 ID', 'Use entered ID') }} · {{ manual }}
          </button>
        </div>
      </div>
      <button type="button" class="refresh" :title="refreshLabel" :aria-label="refreshLabel"
        :disabled="loading" @click="emit('refresh')">
        <Icon :icon="iconRefresh" :class="{ spinning: loading }" width="16" />
      </button>
    </div>
    <small v-if="selected && selected.id !== selected.name" class="model-id" :class="{ hiddenId: open }" :title="selected.id">{{ selected.id }}</small>
    <small v-if="notice" role="status" class="notice">{{ notice }}</small>
  </div>
</template>

<style scoped>
.model-picker { min-width:0; font-weight:400 }
.model-tools,.combobox,.arrow,.refresh,[role=option] { display:flex; align-items:center }
.model-tools { gap:8px }
.combobox { position:relative; flex:1; min-width:0 }
input,.refresh { border:1px solid var(--dt-hairline); background:var(--bg-subtle); color:inherit; border-radius:9px; height:35px }
input { min-width:0; width:100%; padding:0 34px 0 10px; font:inherit; user-select:text; text-overflow:ellipsis }
input:focus { outline:2px solid var(--accent); outline-offset:1px }
button,[role=option] { cursor:pointer; color:inherit }
.arrow,.refresh { justify-content:center; width:35px; flex:none }
.arrow { position:absolute; right:0; height:100%; color:var(--text-secondary) }
.refresh:hover,.arrow:hover { color:var(--accent) }
.refresh:disabled { cursor:wait }
.options { position:absolute; inset:calc(100% + 7px) 0 auto; z-index:45; padding:5px; border-radius:13px }
.options.above { top:auto; bottom:calc(100% + 7px) }
.rows { position:relative; max-height:min(224px,33vh); overflow-y:auto; overscroll-behavior:contain }
[role=option] { padding:8px 10px; border-radius:8px; justify-content:space-between; gap:8px }
[role=option] > div { min-width:0 }
[role=option] svg { flex:none; color:var(--accent) }
.active,.manual:hover { background:var(--dt-nav-active, var(--bg-subtle)) }
strong,small,.manual { display:block; white-space:nowrap; text-overflow:ellipsis; overflow:hidden }
strong { font-size:13px; font-weight:550 }
small,.hint,.manual { color:var(--text-secondary); font-size:12px; line-height:1.5 }
.model-id { margin-top:4px; user-select:text }
.hiddenId { visibility:hidden }
.notice { margin-top:4px; white-space:normal }
.hint,.manual { padding:8px 10px }
.manual { color:var(--accent); width:100%; text-align:left; border-top:1px solid var(--dt-hairline) }
@media (prefers-reduced-motion: no-preference) {
  .spinning { animation:spin 1s linear infinite }
}
@keyframes spin { to { transform:rotate(360deg) } }
</style>
