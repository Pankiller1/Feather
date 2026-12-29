<script setup lang="ts">
import { ref } from 'vue';
import { Icon } from '@iconify/vue';
import iconGrip from '@iconify/icons-tabler/grip-vertical';
import iconUp from '@iconify/icons-tabler/chevron-up';
import iconDown from '@iconify/icons-tabler/chevron-down';
import { useI18n } from '@/i18n';
import { useSettingsStore } from '@/stores/settings';
import { useDesktopText } from '../desktopText';
import { normalizeStageLayout, stageModeLabels } from '../stageLayout';

const settings = useSettingsStore();
const { t } = useI18n();
const tr = useDesktopText();
const rows = ref<HTMLElement | null>(null);
const drag = ref<{ pointer: number; from: number; grab: number; offset: number }>();

function move(from: number, to: number) {
  const order = settings.desktopStageLayout.slice();
  if (from === to || !order[from] || !order[to]) return;
  const [item] = order.splice(from, 1);
  order.splice(to, 0, item);
  settings.desktopStageLayout = order;
}

// Capture on the grip. Keep the persisted order untouched until the drop.
function beginDrag(event: PointerEvent, from: number) {
  if (event.button !== 0 || drag.value || !rows.value) return;
  const handle = event.currentTarget as HTMLElement;
  handle.setPointerCapture(event.pointerId);
  const rect = rows.value.children[from].getBoundingClientRect();
  drag.value = { pointer: event.pointerId, from, grab: event.clientY - rect.top, offset: 0 };
}

function updateDrag(event: PointerEvent) {
  const d = drag.value;
  if (!d || d.pointer !== event.pointerId || !rows.value) return;
  const rect = rows.value.getBoundingClientRect();
  const count = rows.value.children.length;
  const position = (event.clientY - rect.top - d.grab) / (rect.height / count);
  d.offset = Math.max(0, Math.min(count - 1, position)) - d.from;
}

function rowStyle(index: number) {
  const d = drag.value;
  if (!d) return;
  const to = d.from + Math.round(d.offset);
  const offset = index === d.from ? d.offset
    : index > d.from && index <= to ? -1
    : index < d.from && index >= to ? 1 : 0;
  return { transform: 'translateY(' + offset * 100 + '%)' };
}

function endDrag(event: PointerEvent) {
  const d = drag.value;
  if (!d || d.pointer !== event.pointerId) return;
  if (event.type === 'pointerup') move(d.from, d.from + Math.round(d.offset));
  drag.value = undefined;
}
</script>

<template>
  <div class="stage-layout" data-stage-layout @keydown.space.stop>
    <p>{{ tr('拖动调整顺序。勾选的舞台可直接切换，其余收在「更多舞台」。',
      '拖曳調整順序。勾選的舞台可直接切換，其餘收在「更多舞台」。',
      'Drag to reorder. Checked stages appear first. Find the rest in More stages.') }}</p>
    <div ref="rows" :class="{ dragging: drag }">
      <div v-for="(mode, i) in settings.desktopStageLayout" :key="mode.id"
        class="stage-row" :class="{ moving: drag?.from === i }" :style="rowStyle(i)" :data-stage-row="mode.id">
        <span class="grip" aria-hidden="true" @pointerdown.prevent="beginDrag($event, i)"
          @pointermove="updateDrag" @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="endDrag">
          <Icon :icon="iconGrip" />
        </span>
        <label>
          <input v-model="mode.quick" type="checkbox" :data-stage-quick="mode.id" />
          <span class="truncate">{{ t(stageModeLabels[mode.id]) }}</span>
        </label>
        <button type="button" :disabled="i === 0" :title="tr('上移','上移','Move up') + ' · ' + t(stageModeLabels[mode.id])"
          @click="move(i, i - 1)"><Icon :icon="iconUp" /></button>
        <button type="button" :disabled="i === settings.desktopStageLayout.length - 1"
          :title="tr('下移','下移','Move down') + ' · ' + t(stageModeLabels[mode.id])"
          @click="move(i, i + 1)"><Icon :icon="iconDown" /></button>
      </div>
    </div>
    <div class="layout-footer">
      <span>{{ tr('快捷舞台','快捷舞台','Quick access') }} · {{ settings.desktopStageLayout.filter(mode => mode.quick).length }} / {{ settings.desktopStageLayout.length }}</span>
      <button type="button" data-stage-reset @click="settings.desktopStageLayout = normalizeStageLayout()">
        {{ tr('恢复默认','還原預設','Restore defaults') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.stage-layout {
  --muted: var(--text-secondary);
  --hover: var(--dt-hover-row);
  --line: var(--dt-hairline);
  --lift: var(--dt-canvas-bg);
  color: var(--text-primary);
  user-select: none;
  font-size: 13px;
}
.stage-layout.on-stage {
  --muted: rgb(255 255 255 / 70%);
  --hover: rgb(255 255 255 / 12%);
  --line: rgb(255 255 255 / 14%);
  --lift: #353740;
  color: white;
  color-scheme: dark;
}
p, .layout-footer { font-size: 12px; color: var(--muted); }
p { line-height: 1.5; margin: 0 6px 6px; }
.stage-row, label, .layout-footer { display: flex; align-items: center; }
.stage-row { height: 34px; border-radius: 9px; }
.stage-row:hover { background: var(--hover); }
.stage-row.moving { position: relative; z-index: 1; background: var(--lift); box-shadow: 0 3px 14px #0003; }
@media (prefers-reduced-motion: no-preference) {
  .dragging .stage-row:not(.moving) { transition: transform 120ms ease; }
}
label { flex: 1; min-width: 0; gap: 9px; height: 100%; cursor: pointer; }
input { accent-color: var(--accent); cursor: pointer; width: 15px; height: 15px; flex-shrink: 0; }
.grip, button { display: grid; place-items: center; width: 28px; height: 28px; font-size: 16px; color: var(--muted); }
.grip { touch-action: none; cursor: grab; }
.moving .grip { cursor: grabbing; }
button { cursor: pointer; border-radius: 7px; }
button:disabled { opacity: .25; cursor: default; }
button:enabled:hover { background: var(--hover); color: inherit; }
.layout-footer { margin-top: 6px; padding: 6px 0 0 6px; border-top: 1px solid var(--line); justify-content: space-between; }
.layout-footer button { width: auto; padding: 0 8px; font-size: inherit; }
</style>
