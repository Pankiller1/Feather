<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Icon } from '@iconify/vue';
import dismiss from '@iconify/icons-tabler/x';
import { useDraggableSheet } from '@/composables/useDraggableSheet';
import './surfaces.css';

defineProps<{ title:string; queue?:boolean; order?:boolean }>();
const emit = defineEmits<{ close:[] }>();
const drag = useDraggableSheet({ onDismiss:() => emit('close') });
const panel = ref<HTMLElement>();
onMounted(() => {
  drag.setSheetEl(panel.value);
  // Preserve focus when a search field already opened the keyboard.
  if (!panel.value?.contains(document.activeElement)) panel.value?.focus({ preventScroll:true });
});
</script>

<template>
  <div class="phone-shade" @click.self="emit('close')" @keydown.esc.stop="emit('close')">
    <div class="lg-sheet-slide">
      <section ref="panel" class="drawer phone-surface phone-sheet" :class="{ 'queue-drawer':queue }"
        role="dialog" aria-modal="true" :aria-label="title" tabindex="-1">
        <div class="sheet-head" @touchstart.passive="drag.onHandleTouchStart" @touchmove="drag.onHandleTouchMove"
          @touchend="drag.onHandleTouchEnd" @touchcancel="drag.reset">
          <div class="sheet-handle" aria-hidden="true" />
          <div class="sheet-title">
            <h2>{{ title }}</h2>
            <slot name="action" />
            <button class="sheet-close" aria-label="关闭" @click="emit('close')"><Icon :icon="dismiss" /></button>
          </div>
        </div>
        <div class="sheet-body" :class="{ 'queue-body':queue, 'order-body':order }">
          <slot />
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.drawer { outline:none; }
</style>
