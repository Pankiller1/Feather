<script setup lang="ts">
import { inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { phoneMotion } from './choice';

const props = defineProps<{ count:number; start:number }>();
const emit = defineEmits<{ select:[index:number] }>();
const motion = inject(phoneMotion, ref(true));
const rail = ref<HTMLElement>();
const index = ref(props.start);
const width = ref(0);
const pitch = ref(0);
let observer: ResizeObserver | undefined;

function resize() {
  const el = rail.value;
  if (!el) return;
  const available = el.clientWidth * .77;
  width.value = Math.floor(Math.min(available, (el.clientHeight - 28) * 9 / 16, 480));
  pitch.value = width.value + 16;
  void nextTick(() => { if (rail.value) rail.value.scrollLeft = index.value * pitch.value; });
}

function scroll() {
  if (!rail.value || !pitch.value) return;
  const i = Math.max(0, Math.min(props.count - 1, Math.round(rail.value.scrollLeft / pitch.value)));
  if (i === index.value) return;
  index.value = i;
  emit('select', i);
}

function go(i: number, instant = false) {
  if (!rail.value || i < 0 || i >= props.count) return;
  const animate = motion.value && !instant && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  rail.value.scrollTo({ left:i * pitch.value, behavior:animate ? 'smooth' : 'auto' });
}
defineExpose({ go });
onMounted(() => {
  resize();
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resize);
    observer.observe(rail.value!);
  } else window.addEventListener('resize', resize);
});
watch(() => props.count, resize, { flush:'post' });
onBeforeUnmount(() => {
  observer?.disconnect();
  window.removeEventListener('resize', resize);
});
</script>

<template>
  <div ref="rail" class="rail" :style="{ '--pitch':pitch+'px', '--width':width+'px' }"
    @scroll.passive="scroll">
    <div v-for="i in count" :key="i" class="slide" :class="{ current:i-1===index }"
      :aria-hidden="i-1!==index">
      <div v-if="Math.abs(i-1-index)<=1" class="paper">
        <slot :index="i-1" :active="i-1===index" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.rail {
  flex:1; min-height:0; display:flex; overflow-x:auto; overflow-y:hidden; overscroll-behavior:contain;
  scroll-snap-type:x mandatory; scrollbar-width:none; touch-action:pan-x;
}
.rail::-webkit-scrollbar { display:none; }
.rail::before,.rail::after { content:''; flex:0 0 calc((100% - var(--pitch)) / 2); }
.slide { flex:0 0 var(--pitch); display:grid; place-items:center; scroll-snap-align:center; scroll-snap-stop:always; }
.paper {
  width:var(--width); aspect-ratio:9/16; height:calc(var(--width) * 16 / 9);
  position:relative; isolation:isolate; overflow:hidden; border-radius:16px;
  box-shadow:0 2px 3px #10102014,0 9px 21px -8px #10102045;
}
.rail .paper { transition:transform .24s var(--spring),opacity .22s; }
.rail .slide:not(.current) .paper { transform:scale(.94); opacity:.72; }
</style>
