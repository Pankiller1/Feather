<script setup lang="ts">
import { computed } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import mark from '../../design/feather-air/line/Feather.svg';
import smallMark from '../../design/feather-air/line/Feather-small.svg';
import redMark from '../../design/feather-air/line/Feather-white-red.svg';
import smallRedMark from '../../design/feather-air/line/Feather-small-white-red.svg';

const props = withDefaults(defineProps<{ size?: number }>(), { size: 32 });
const settings = useSettingsStore();
const src = computed(() => {
  const red = settings.appIcon === 'white-red';
  if (props.size <= 32) return red ? smallRedMark : smallMark;
  return red ? redMark : mark;
});
</script>

<template>
  <img
    class="ml-mark"
    :src="src"
    :width="size"
    :height="size"
    :style="{ borderRadius: Math.round(size * 0.235) + 'px' }"
    alt="Feather"
    draggable="false"
  />
</template>

<style scoped>
.ml-mark {
  flex-shrink: 0;
  display: inline-block;
}
</style>
