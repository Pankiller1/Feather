<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { generateSdfDisplacementMapDataUrl, getOpticalProfile } from '@/utils/liquidGlassLens';

const props = defineProps<{ surface: HTMLElement; dock: HTMLElement }>();
// WebKit accepts backdrop-filter: url(...) but ignores the displacement primitive.
// In that engine, replace just the rectangle behind the dock in the browsing layer.
const webkit = CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
const profile = getOpticalProfile('liquid', 'dock')!;
const width = ref(0);
const height = ref(0);
const x = ref(0);
const y = ref(0);
const bevel = computed(() => Math.min(profile.maxBevelPx, height.value * profile.bevelRatio));
const map = computed(() => width.value && height.value
  ? generateSdfDisplacementMapDataUrl(width.value, height.value, 22, bevel.value)
  : '');
const region = computed(() => ({ x: x.value, y: y.value, width: width.value, height: height.value }));

function measure() {
  const { surface, dock } = props;
  width.value = dock.offsetWidth;
  height.value = dock.offsetHeight;
  if (!webkit) return;
  // Convert window coordinates to local CSS pixels, including desktop UI zoom.
  const bounds = surface.getBoundingClientRect();
  const frame = dock.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  x.value = Math.round((frame.left - bounds.left) * surface.offsetWidth / bounds.width);
  y.value = Math.round((frame.top - bounds.top) * surface.offsetHeight / bounds.height);
}

let observer: ResizeObserver | undefined;
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return;
  observer = new ResizeObserver(measure);
  observer.observe(props.dock);
  if (webkit) observer.observe(props.surface);
});
onUnmounted(() => observer?.disconnect());
</script>

<template>
  <svg v-if="map" width="0" height="0" class="absolute pointer-events-none" aria-hidden="true"
    :data-dock-lens="webkit ? 'surface' : 'backdrop'">
    <defs>
      <filter id="dt-dock-refraction" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
        <feImage v-bind="region" :href="map" preserveAspectRatio="none" result="lens" />
        <feDisplacementMap v-bind="region" in="SourceGraphic" in2="lens" :scale="bevel * profile.strength"
          xChannelSelector="R" yChannelSelector="G" result="bent" />
        <template v-if="webkit">
          <feComposite in="SourceGraphic" in2="lens" operator="out" result="outside" />
          <feMerge>
            <feMergeNode in="outside" />
            <feMergeNode in="bent" />
          </feMerge>
        </template>
      </filter>
    </defs>
  </svg>
</template>
