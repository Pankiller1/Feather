<script setup lang="ts">
import mark from '../../design/feather-air/line/Feather.svg';
import smallMark from '../../design/feather-air/line/Feather-small.svg';

withDefaults(defineProps<{ size?: number }>(), { size: 32 });
</script>

<template>
  <img
    class="ml-mark"
    :src="size <= 32 ? smallMark : mark"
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
