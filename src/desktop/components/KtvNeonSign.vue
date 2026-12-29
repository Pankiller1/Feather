<script setup lang="ts">
import { computed } from 'vue';
import type { KtvSignStyle } from '@/stores/settings';
import KtvRetroTubes from './KtvRetroTubes.vue';
import KtvScriptTubes from './KtvScriptTubes.vue';

const props = defineProps<{ variant: KtvSignStyle; motion?: boolean; preview?: boolean }>();
const label = computed(() => props.variant === 'script' ? 'Feather' : 'Feather Studio');
</script>

<template>
  <svg
    class="sign"
    :class="{ breathing: motion && !preview, preview, script: variant === 'script' }"
    :viewBox="variant === 'script' ? '0 0 500 180' : '240 405 2310 825'"
    :role="preview ? undefined : 'img'"
    :aria-label="preview ? undefined : label"
    :aria-hidden="preview || undefined"
    :data-ktv-neon="preview ? undefined : variant"
    fill="none"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <title v-if="!preview">{{ label }}</title>
    <KtvScriptTubes v-if="variant === 'script'" />
    <KtvRetroTubes v-else />
  </svg>
</template>

<style scoped>
.sign {
  overflow: visible;
  pointer-events: none;
}
.sign:not(.preview) {
  position: absolute;
  top: 32%;
  left: 50%;
  width: min(60cqw, 106cqh);
  height: auto;
  transform: translate(-50%, -50%) rotate(var(--tilt, 0deg));
}
.script { --tilt: -6deg; }
.script:not(.preview) { width: min(45cqw, 79cqh); }
.preview { width: 96px; height: 48px; transform: rotate(var(--tilt, 0deg)); }
/* The colored tube stays visible while its white core and surrounding glow recede. */
.breathing :deep(.gas) { --dim: .58; }
.breathing :deep(.halo) { --dim: .05; }
.breathing :deep(.core) { --dim: .22; }
.breathing :deep(.gas),
.breathing :deep(.halo),
.breathing :deep(.core) {
  animation: neon-breathe 3.6s ease-in-out infinite;
}
@keyframes neon-breathe {
  0%, 100% { opacity: 1; }
  50% { opacity: var(--dim); }
}
</style>
