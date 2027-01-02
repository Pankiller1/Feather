<script setup lang="ts">
import { inject, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { activeChoice, choicePlacement, phoneMotion } from './choice';
import './surfaces.css';

const props = defineProps<{ title:string; anchor?:HTMLElement }>();
const emit = defineEmits<{ close:[] }>();
const active = inject(activeChoice, shallowRef<() => void>());
const motion = inject(phoneMotion, ref(true));
const box = ref<HTMLElement>();
// The release that opened the popup can dispatch a synthetic click onto its backdrop.
let pressedHere = false;
let observer:ResizeObserver | undefined;
function guard(event:MouseEvent) {
  if (!pressedHere && event.detail) {
    event.stopPropagation();
    event.preventDefault();
  }
  pressedHere = false;
}
function close() { emit('close'); }
function place() {
  const menu = box.value;
  if (!menu || !props.anchor) return;
  if (!props.anchor.isConnected) { close(); return; }
  const root = menu.parentElement!;
  const safe = getComputedStyle(root);
  const rect = choicePlacement(props.anchor.getBoundingClientRect(), {
    width:root.clientWidth, left:parseFloat(safe.paddingLeft), right:parseFloat(safe.paddingRight),
    top:parseFloat(safe.paddingTop), bottom:root.clientHeight - parseFloat(safe.paddingBottom),
  }, menu.offsetWidth, menu.scrollHeight + 2);
  Object.assign(menu.style, { top:rect.top+'px', left:rect.left+'px', maxHeight:rect.maxHeight+'px',
    transformOrigin:rect.up ? 'right bottom' : 'right top' });
}
onMounted(() => {
  active.value = close;
  place();
  box.value!.focus({ preventScroll:true });
  observer = new ResizeObserver(place);
  observer.observe(box.value!.parentElement!);
  if (props.anchor) observer.observe(props.anchor);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  if (active.value === close) active.value = undefined;
});
</script>

<template>
  <Teleport to="body">
    <div class="backdrop" @pointerdown="pressedHere = true" @click.capture="guard" @click.self="close" @keydown.esc.stop="close">
      <section class="phone-surface popup" :class="{ anchored:anchor, animate:motion }" ref="box"
        tabindex="-1" role="dialog" aria-modal="true" :aria-label="title">
        <slot />
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.backdrop { position:fixed; inset:0; z-index:84; background:#0b0c202e; display:grid; place-items:center;
  padding:calc(var(--safe-top,0px) + 10px) calc(var(--safe-right,0px) + 12px) calc(var(--safe-bottom,0px) + 10px) calc(var(--safe-left,0px) + 12px); }
.popup { width:min(310px,100%); max-height:100%; overflow:auto; overscroll-behavior:contain; border-radius:22px; padding:16px; outline:none; }
.anchored { position:absolute; width:min(238px,calc(100% - 24px)); padding:6px; }
.popup :deep(button) { display:flex; align-items:center; justify-content:center; gap:12px; min-height:46px; font-size:16px; font-weight:520; border-radius:15px; }
.anchored :deep(button) { width:100%; justify-content:flex-start; padding:6px 15px; }
.popup :deep(button:active),.popup :deep(button:focus-visible) { background:var(--bg-subtle); }
.popup :deep(svg) { font-size:20px; }
.popup :deep(hr) { border:0; border-top:1px solid var(--hairline); margin:4px 12px; }
.popup :deep(p) { font-size:16px; font-weight:600; text-align:center; margin:8px 0 17px; overflow-wrap:anywhere; }
.popup :deep(footer) { display:grid; grid-template-columns:1fr 1fr; gap:6px; }
.popup :deep(.danger) { color:#dc3949; }
.dark .popup :deep(.danger) { color:#ff8992; }
@media (prefers-reduced-motion:no-preference) {
  .animate { animation:open .16s ease-out; }
  @keyframes open { from { opacity:0; transform:scale(.88); } }
}
</style>
