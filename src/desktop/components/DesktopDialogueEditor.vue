<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref } from 'vue';
import { Icon } from '@iconify/vue';
import check from '@iconify/icons-tabler/check';
import arrow from '@iconify/icons-tabler/chevron-right';
import exchange from '@iconify/icons-tabler/arrows-exchange';
import edit from '@iconify/icons-tabler/edit';
import { assignDialogueRoles, type DialogueLine, type DialogueRoles, type Side } from '@/utils/dialogueStage';
import { useDesktopText } from '../desktopText';

const props = defineProps<{
  lines: DialogueLine[];
  roles: DialogueRoles;
  initial: number;
  active: number;
  title: string;
  point?: { x: number; y: number };
  saving: boolean;
  failed: boolean;
}>();
const emit = defineEmits<{ change: [roles: DialogueRoles]; close: [] }>();
const tr = useDesktopText();
const dialog = ref<HTMLDialogElement>();
const menu = ref(!!props.point);
const onward = ref(false);
const confirming = ref(false);
const cancel = ref<HTMLButtonElement>();
const selected = ref(new Set<number>());
let anchor: number | undefined;
const target = computed(() => props.lines[props.initial]);
const all = computed(() => selected.value.size === props.lines.length);
const hasRoles = computed(() => Object.keys(props.roles).length > 0);
const sides = computed(() => [
  { side: 'left', name: tr('左侧', '左側', 'Left'), short: tr('左', '左', 'L') },
  { side: 'right', name: tr('右侧', '右側', 'Right'), short: tr('右', '右', 'R') },
  { side: 'both', name: tr('合唱', '合唱', 'Duet'), short: tr('合', '合', 'LR') },
] as const);
const heading = computed(() => tr('对白编辑', '對白編輯', 'Edit dialogue'));
const swapLabel = computed(() => tr('交换整首歌左右角色', '交換整首歌左右角色', 'Swap left and right'));
const resetLabel = computed(() => tr('恢复整首自动分配', '恢復整首自動分配', 'Reset entire song'));
const resetLine = computed(() => tr('恢复本句自动分配', '恢復本句自動分配', 'Reset line to auto'));

function timestamp(ms: number) {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function position() {
  const el = dialog.value;
  if (!el) return;
  if (props.point && menu.value) {
    el.style.left = Math.max(8, Math.min(props.point.x, window.innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = Math.max(8, Math.min(props.point.y, window.innerHeight - el.offsetHeight - 8)) + 'px';
  } else {
    el.style.left = el.style.top = '';
    el.querySelector<HTMLElement>('[data-initial]')?.scrollIntoView({ block: 'center' });
  }
}

onMounted(() => {
  dialog.value?.showModal();
  position();
  window.addEventListener('resize', repositionMenu);
});
function repositionMenu() {
  if (menu.value) position();
}
onBeforeUnmount(() => {
  window.removeEventListener('resize', repositionMenu);
  dialog.value?.close();
});
// Batch actions and confirmation buttons disappear after use. Keep keyboard
// events inside the dialog instead of passing them to the player's shortcuts.
onUpdated(() => {
  if (document.activeElement === document.body) dialog.value?.focus({ preventScroll: true });
});

function showEditor() {
  menu.value = false;
  nextTick(() => {
    position();
    dialog.value?.querySelector<HTMLButtonElement>('[data-initial] button')?.focus({ preventScroll: true });
  });
}

function toggle(index: number, range: boolean) {
  const set = selected.value;
  const first = range && anchor !== undefined ? anchor : index;
  const add = !set.has(index);
  for (let i = Math.min(first, index); i <= Math.max(first, index); i++) {
    if (add) set.add(i);
    else set.delete(i);
  }
  anchor = index;
}

function selectAll() {
  selected.value = new Set(all.value ? [] : props.lines.map(line => line.index));
  anchor = undefined;
}

function apply(lines: DialogueLine[], side: Side | 'auto' | 'swap') {
  emit('change', assignDialogueRoles(props.roles, lines, side));
  if (menu.value) emit('close');
}

function batch(side: Side | 'auto') {
  apply(props.lines.filter(line => selected.value.has(line.index)), side);
  selected.value.clear();
  anchor = undefined;
}

function reset() {
  emit('change', {});
  confirming.value = false;
  selected.value.clear();
  anchor = undefined;
  if (menu.value) emit('close');
}

function confirmReset() {
  confirming.value = true;
  nextTick(() => cancel.value?.focus());
}

function dismiss() {
  if (confirming.value) confirming.value = false;
  else if (onward.value) onward.value = false;
  else emit('close');
}
</script>

<template>
  <dialog ref="dialog" :class="{ menu }" :aria-label="heading" @keydown.stop @cancel.prevent="dismiss"
    @contextmenu.prevent.stop @click.self="emit('close')">
    <div v-if="menu" class="actions" :inert="confirming">
      <p class="excerpt" dir="auto">{{ target.text }}</p>
      <button v-if="onward" class="back" @click="onward = false"><Icon :icon="arrow" />
        {{ tr('从本句到结尾', '從本句到結尾', 'From here to the end') }}
      </button>
      <button v-for="option in sides" :key="option.side" :aria-pressed="!onward && target.side === option.side"
        @click="apply(onward ? lines.slice(initial) : [target], option.side)">
        <i :class="option.side" />{{ option.name }}
        <Icon v-if="!onward && target.side === option.side" class="end" :icon="check" />
      </button>
      <template v-if="!onward">
        <button @click="onward = true">
          {{ tr('从此句开始指定角色', '從此句開始指定角色', 'Assign from here') }}<Icon class="end" :icon="arrow" />
        </button>
        <button :disabled="!roles[target.roleKey]" @click="apply([target], 'auto')">{{ resetLine }}</button>
        <hr />
        <button @click="showEditor"><Icon :icon="edit" />{{ heading }}</button>
        <button @click="apply(lines, 'swap')"><Icon :icon="exchange" />{{ swapLabel }}</button>
        <button :disabled="!hasRoles" @click="confirmReset">{{ resetLabel }}</button>
      </template>
    </div>

    <div v-else class="editor" :inert="confirming">
      <header>
        <div class="heading"><h2>{{ heading }}</h2><p>{{ title }}</p></div>
        <button @click="apply(lines, 'swap')"><Icon :icon="exchange" />{{ swapLabel }}</button>
        <button :disabled="!hasRoles" @click="confirmReset">{{ resetLabel }}</button>
      </header>
      <div class="tools">
        <button @click="selectAll">{{ all ? tr('取消全选', '取消全選', 'Deselect all') : tr('全选', '全選', 'Select all') }}</button>
        <template v-if="selected.size">
          <span>{{ tr('已选', '已選', 'Selected') }} {{ selected.size }}</span>
          <div class="spacer" />
          <button v-for="option in sides" :key="option.side" @click="batch(option.side)">
            <i :class="option.side" />{{ option.name }}
          </button>
          <button @click="batch('auto')">{{ tr('恢复自动', '恢復自動', 'Reset') }}</button>
        </template>
        <span v-else>{{ tr('点击歌词多选，按住 Shift 连选', '點擊歌詞多選，按住 Shift 連選', 'Click lyrics to select multiple lines, Shift-click for a range') }}</span>
      </div>
      <div class="list dt-scroll">
        <div v-for="line in lines" :key="line.roleKey" class="row" :class="{ selected: selected.has(line.index) }"
          :data-initial="line.index === initial || undefined" :aria-current="line.index === active || undefined">
          <button class="lyric" role="checkbox" :autofocus="line.index === initial"
            :aria-checked="selected.has(line.index)" @click="toggle(line.index, $event.shiftKey)">
            <span class="box"><Icon v-if="selected.has(line.index)" :icon="check" /></span>
            <time>{{ timestamp(line.startMs) }}</time><span dir="auto">{{ line.text }}</span>
          </button>
          <button v-if="roles[line.roleKey]" class="manual" :title="resetLine" :aria-label="resetLine" @click="apply([line], 'auto')">
            {{ tr('手动', '手動', 'Manual') }} ↶
          </button>
          <span v-else class="auto">{{ tr('自动', '自動', 'Auto') }}</span>
          <div class="choices" role="group" :aria-label="line.text">
            <button v-for="option in sides" :key="option.side" :class="option.side" :aria-label="option.name"
              :aria-pressed="line.side === option.side" @click="apply([line], option.side)">{{ option.short }}</button>
          </div>
        </div>
      </div>
      <footer>
        <button v-if="failed" @click="emit('change', roles)">{{ tr('保存失败，点击重试', '儲存失敗，點擊重試', 'Save failed. Retry') }}</button>
        <span v-else>{{ saving ? tr('正在保存…', '正在儲存…', 'Saving…') : tr('更改自动保存在本机', '變更自動儲存在本機', 'Changes save automatically on this device') }}</span>
        <button class="done" @click="emit('close')">{{ tr('完成', '完成', 'Done') }}</button>
      </footer>
    </div>

    <div v-if="confirming" class="confirm">
      <div>
        <strong>{{ resetLabel }}？</strong>
        <p>{{ tr('将清除这首歌的所有手动分配。', '將清除這首歌的所有手動分配。', 'All manual assignments for this song will be cleared.') }}</p>
        <button ref="cancel" @click="confirming = false">{{ tr('取消', '取消', 'Cancel') }}</button>
        <button class="done" @click="reset">{{ tr('恢复自动', '恢復自動', 'Reset') }}</button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  padding: 0;
  color: #fafafa;
  font-size: 13px;
  line-height: 1.45;
  width: min(720px, 94vw);
  max-width: none;
  max-height: none;
  border-radius: 22px;
  border: 1px solid #ffffff26;
  background: #171921f5;
  backdrop-filter: blur(36px);
  box-shadow: 0 24px 80px #0006;
  overflow: hidden;
  user-select: none;
}
dialog::backdrop { background: #06081266; }
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 11px;
  border-radius: 9px;
  background: #ffffff0f;
  font-weight: 500;
  flex-shrink: 0;
  cursor: pointer;
}
button:hover:enabled { background-color: #ffffff22; }
button:disabled { opacity: .35; cursor: default; }
button:focus-visible { outline: 2px solid var(--sent); outline-offset: -2px; }
svg { width: 16px; height: 16px; }
i { width: 15px; height: 12px; border-radius: 6px; background: var(--color); }
.left { --color: var(--received); }
.right { --color: var(--sent); }
.both { --color: linear-gradient(110deg, var(--received) 20%, var(--sent) 80%); }
.menu { inset: auto; margin: 0; width: 234px; border-radius: 15px; }
.menu::backdrop { background: transparent; }
.actions { padding: 6px; overflow-y: auto; max-height: calc(100vh - 18px); }
.actions button { width: 100%; justify-content: start; gap: 9px; background: transparent; }
.actions button:hover:enabled { background: #ffffff1c; }
.excerpt, .heading p { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: #ffffffa8; }
.excerpt { padding: 6px 11px; font-size: 12px; }
.back svg { transform: rotate(180deg); }
.end { margin-left: auto; }
hr { margin: 5px; border-color: #ffffff1c; }
.editor { display: flex; flex-direction: column; height: min(780px, 82vh); }
header, .tools, footer, .row { display: flex; align-items: center; gap: 8px; flex: none; }
header { padding: 19px 22px; }
.heading { min-width: 0; margin-right: auto; }
h2 { font-size: 19px; font-weight: 650; }
.tools, footer { padding: 10px 22px; color: #ffffffad; font-size: 12px; }
.tools { background: #ffffff09; border-block: 1px solid #ffffff12; }
.tools button, footer button { color: white; }
.spacer { flex: 1; }
.list { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 6px 10px; }
.row { border-radius: 11px; min-height: 48px; padding: 4px 12px 4px 4px; }
.row:hover { background: #ffffff09; }
.row.selected { background: #ffffff13; }
.lyric { justify-content: start; gap: 13px; text-align: start; flex: 1; min-width: 0; align-self: stretch; font-size: 14px; overflow-wrap: anywhere; }
.lyric, .lyric:hover:enabled { background: transparent; }
.box { flex: none; width: 16px; height: 16px; display: grid; place-content: center; border-radius: 5px; border: 1px solid #ffffff45; }
.selected .box, .done, .done:hover:enabled { background: var(--sent); color: var(--ink); }
time { font-size: 12px; font-variant-numeric: tabular-nums; min-width: 34px; color: #ffffff80; }
.row[aria-current=true] time { color: var(--sent); font-weight: bold; }
.manual, .auto { width: 64px; text-align: center; font-size: 12px; padding-inline: 2px; }
.manual { background: transparent; color: var(--sent); }
.auto { color: #ffffff80; }
.choices { display: flex; background: #ffffff0d; padding: 3px; border-radius: 11px; }
.choices button { padding: 5px; width: 38px; font-size: 12px; border-radius: 8px; background: transparent; color: #ffffffb0; }
.choices button[aria-pressed=true] { background: var(--color); color: var(--ink); font-weight: 700; }
footer { justify-content: space-between; border-top: 1px solid #ffffff14; padding-block: 13px; }
.done { padding-inline: 20px; font-size: 13px; font-weight: 650; }
.done:hover { filter: brightness(1.06); }
.confirm { position: absolute; inset: 0; background: #10121bc9; backdrop-filter: blur(10px); display: grid; place-items: center; padding: 14px; text-align: center; }
.confirm strong { font-size: 16px; }
.confirm p { color: #ffffffad; margin: 8px 0 18px; }
.confirm button { margin: 3px; }
</style>
