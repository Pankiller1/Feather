<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { artworkSources } from './songArtwork';

const props = defineProps<{ image?: string; alternative?: string; name?: string }>();
const emit = defineEmits<{ missing: [] }>();
const urls = computed(() => artworkSources(props.image, props.alternative));
const index = ref(0);
watch(urls, () => { index.value = 0; });
function failed() {
  if (++index.value >= urls.value.length) emit('missing');
}
</script>

<template>
  <span class="picture" aria-hidden="true">
    <span>{{ name?.trim().slice(0, 1).toUpperCase() || '♪' }}</span>
    <img v-if="urls[index]" :key="urls[index]" :src="urls[index]" alt="" draggable="false" @error="failed" />
  </span>
</template>

<style scoped>
.picture { display:grid; place-items:center; position:relative; overflow:hidden; background:linear-gradient(135deg, var(--bg-subtle),rgba(var(--accent-rgb),.25)); color:var(--ink); font-weight:650; }
.picture img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:var(--picture-position,50% 50%); }
</style>
