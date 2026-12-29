<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconDots from '@iconify/icons-tabler/dots';

defineProps<{ label: string; compact?: boolean; panel?: boolean }>();
const trigger = ref<HTMLButtonElement>();
const popup = ref<HTMLDivElement>();
const open = ref(false);

function close(restoreFocus = false) {
  open.value = false;
  if (restoreFocus) trigger.value?.focus({ preventScroll: true });
}

function dismiss(event: Event) {
  const path = event.composedPath();
  if (popup.value && path.includes(popup.value)) return;
  if (trigger.value && path.includes(trigger.value)) return;
  close();
}

function onAction(event: MouseEvent) {
  if ((event.target as Element).closest('button:not(:disabled)')) close(true);
}

function moveFocus(step: number) {
  const buttons = Array.from(popup.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (buttons.length) buttons[(index + step + buttons.length) % buttons.length].focus();
}

watch(open, async (visible, _, onCleanup) => {
  if (!visible) return;
  // The sidebar and the stage scroll independently. Keep the menu outside their clipping bounds.
  document.addEventListener('pointerdown', dismiss, true);
  document.addEventListener('focusin', dismiss, true);
  document.addEventListener('scroll', dismiss, true);
  window.addEventListener('resize', dismiss);
  onCleanup(() => {
    document.removeEventListener('pointerdown', dismiss, true);
    document.removeEventListener('focusin', dismiss, true);
    document.removeEventListener('scroll', dismiss, true);
    window.removeEventListener('resize', dismiss);
  });
  await nextTick();
  if (!popup.value || !trigger.value) return;
  const rect = trigger.value.getBoundingClientRect();
  const menu = popup.value;
  const gap = 6;
  const above = rect.top - gap;
  const below = window.innerHeight - rect.bottom - gap;
  const flip = menu.offsetHeight > below && above > below;
  menu.style.maxHeight = Math.max(0, (flip ? above : below) - gap) + 'px';
  menu.style.top = (flip ? above - menu.offsetHeight : rect.bottom + gap) + 'px';
  menu.style.left = Math.max(gap, Math.min(rect.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - gap)) + 'px';
  menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
});
</script>

<template>
  <button
    ref="trigger" type="button" :title="label" :aria-label="label" :aria-expanded="open"
    :class="panel ? 'dt-ghost-btn !rounded-full' : compact ? 'dt-more compact' : 'dt-more'"
    @keydown.space.stop
    @click="open = !open" @keydown.down.prevent.stop="open = true" @keydown.esc.stop="close(true)"
  >
    <slot name="trigger"><Icon :icon="iconDots" :class="compact ? 'w-4 h-4' : 'w-5 h-5'" /></slot>
  </button>
  <Teleport to="body">
    <div
      v-if="open" ref="popup" role="group" :aria-label="label"
      class="dt-actions dt-popover dt-scroll" :class="{ 'dt-actions-panel': panel }"
      @click="onAction" @keydown.esc.stop.prevent="close(true)"
      @keydown.down.stop.prevent="moveFocus(1)" @keydown.up.stop.prevent="moveFocus(-1)"
      @keydown.space.stop
    >
      <slot />
    </div>
  </Teleport>
</template>

<style scoped>
.dt-more {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: var(--bg-subtle);
  color: var(--accent);
  cursor: pointer;
}
.dt-more.compact {
  width: 26px;
  height: 26px;
  color: var(--text-secondary);
  background: transparent;
}
.dt-more:hover, .dt-more[aria-expanded="true"] { background: var(--dt-selected-row); color: var(--accent); }
.dt-actions {
  position: fixed;
  z-index: 140;
  width: max-content;
  min-width: 188px;
  max-width: calc(100vw - 12px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 5px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--dt-canvas-solid) 85%, var(--dt-glass-popover-bg));
  color: var(--text-primary);
  user-select: none;
}
.dt-actions-panel { width: 352px; padding: 10px; }
.dt-actions :deep(.dt-menu-item) {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 32px;
  padding: 6px 10px;
  background: transparent;
  color: inherit;
  border: 0;
  border-radius: 9px;
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}
.dt-actions :deep(.dt-menu-item:is(:hover, :focus-visible)) { background: var(--dt-hover-row); }
.dt-actions :deep(.dt-menu-item[aria-pressed="true"]) { color: var(--accent); }
.dt-actions :deep(.dt-menu-item:disabled) { opacity: 0.55; cursor: default; }
.dt-actions :deep(.dt-menu-heading) {
  margin: 5px 0 1px;
  padding: 8px 10px 2px;
  border-top: 1px solid var(--dt-hairline);
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 600;
}
</style>
