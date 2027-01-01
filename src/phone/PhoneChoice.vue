<script setup lang="ts" generic="T extends string | number">
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { Icon } from '@iconify/vue';
import down from '@iconify/icons-tabler/chevron-down';
import dots from '@iconify/icons-tabler/dots';
import check from '@iconify/icons-tabler/check';
import { echoSystem } from '@/native/echoSystem';
import { phoneMotion, activeChoice, choicePlacement, type ChoiceOption } from './choice';
import './surfaces.css';

const props = defineProps<{
  title:string;
  modelValue:T;
  options:readonly ChoiceOption<T>[];
  disabled?:boolean;
  direction?:T;
}>();
const emit = defineEmits<{ 'update:modelValue':[value:T] }>();
const motion = inject(phoneMotion, ref(true));
const active = inject(activeChoice, shallowRef<() => void>());
const visible = computed(() => active.value === close);
const sorting = computed(() => props.direction !== undefined);
const checked = (value:T) => value === props.modelValue || value === props.direction;
const current = computed(() => props.options.filter(row => checked(row.value)).map(row => row.label).join('，'));
const groups = computed(() => {
  const split = props.options.findIndex(row => row.divider);
  return sorting.value && split > 0
    ? [props.options.slice(0,split), props.options.slice(split)] : [props.options];
});
const trigger = ref<HTMLButtonElement>();
const popup = ref<HTMLElement>();

function close() {
  if (!visible.value) return;
  active.value = undefined;
  void nextTick(() => trigger.value?.focus({ preventScroll:true }));
}

function open() {
  if (sorting.value) echoSystem.haptic('selection');
  active.value = close;
}
function select(value:T) {
  if (!visible.value) return;
  close();
  if (!checked(value)) {
    echoSystem.haptic('selection');
    emit('update:modelValue', value);
  }
}

function place() {
  const anchor = trigger.value;
  const box = popup.value;
  if (!anchor || !box) return;
  const layer = box.parentElement!;
  const safe = getComputedStyle(layer);
  const layout = choicePlacement(anchor.getBoundingClientRect(), {
    top:parseFloat(safe.paddingTop), bottom:layer.clientHeight - parseFloat(safe.paddingBottom),
    left:parseFloat(safe.paddingLeft), right:parseFloat(safe.paddingRight), width:layer.clientWidth,
  }, box.offsetWidth, box.scrollHeight + 2);
  Object.assign(box.style, {
    left:layout.left + 'px', top:layout.top + 'px', maxHeight:layout.maxHeight + 'px',
    transformOrigin:'right ' + (layout.up ? 'bottom' : 'top'),
  });
  const selected = box.querySelector<HTMLElement>('[aria-checked=true]');
  if (selected) box.scrollTop = selected.offsetTop - (box.clientHeight - selected.offsetHeight) / 2;
}
watch(popup, (box, _, cleanup) => {
  if (!box) return;
  place();
  box.focus({ preventScroll:true });
  const observer = new ResizeObserver(place);
  observer.observe(box.parentElement!);
  if (trigger.value) observer.observe(trigger.value);
  cleanup(() => observer.disconnect());
}, { flush:'post' });
watch(() => props.disabled, disabled => { if (disabled) close(); });
onBeforeUnmount(() => { if (visible.value) active.value = undefined; });

function navigate(e:KeyboardEvent) {
  if (e.key === 'Escape') { e.preventDefault(); close(); return; }
  const buttons = Array.from(popup.value!.querySelectorAll('button'));
  const index = buttons.findIndex(el => el === document.activeElement);
  if (index < 0 && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    buttons.find(el => el.getAttribute('aria-checked') === 'true')?.focus();
    return;
  }
  if (!['ArrowUp','ArrowDown','Tab','Home','End'].includes(e.key)) return;
  e.preventDefault();
  const backwards = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey);
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1
    : index < 0 ? backwards ? buttons.length - 1 : 0 : (index + (backwards ? -1 : 1) + buttons.length) % buttons.length;
  buttons[next]?.focus();
}
</script>

<template>
  <button ref="trigger" type="button" class="choice" :class="{ sorting }" :disabled="disabled"
    :aria-label="title + '，' + current" aria-haspopup="menu" :aria-expanded="visible" @click="open">
    <Icon v-if="sorting" :icon="dots" />
    <template v-else><span>{{ title }}</span><span class="value">{{ current }}</span><Icon :icon="down" /></template>
  </button>
  <Teleport to="body">
    <Transition name="choice-fade">
      <div v-if="visible" class="choice-layer" :class="{ still:!motion }" @click.self="close" @keydown.stop="navigate">
        <div ref="popup" class="phone-surface choice-menu" :class="{ 'sort-menu':sorting }" role="menu" :aria-label="title" tabindex="-1">
          <div v-for="(group,i) in groups" :key="i" role="group" :aria-label="sorting ? (i ? '排序方向' : '排序依据') : title">
            <button v-for="item in group" :key="item.value" type="button" role="menuitemradio"
              :aria-checked="checked(item.value)" :class="{ divider:item.divider }" @click="select(item.value)">
              <i v-if="item.color" :style="{ background:item.color }" />
              <span :style="item.size ? { fontSize:item.size + 'px', fontWeight:700 } : undefined">{{ item.label }}</span>
              <Icon v-if="checked(item.value)" :icon="check" />
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.choice { display:flex; width:100%; align-items:center; min-height:55px; text-align:left; font-size:15px; font-weight:500; gap:6px; }
.choice:focus-visible { outline:none; color:var(--ink); background:var(--bg-subtle); border-radius:12px; }
.choice:disabled { opacity:.5; }
.value { margin-left:auto; text-align:right; font-weight:450; color:var(--ink); }
.choice svg { flex:none; color:var(--text-tertiary); }
.sorting { width:44px; min-height:44px; flex:none; justify-content:center; border-radius:50%; background:var(--bg-subtle);
  box-shadow:inset 0 1px 1px #ffffff38; transition:transform .18s; }
.sorting:active { transform:scale(.92); }
.sorting svg { font-size:23px; color:var(--text-primary); }
.choice-layer { position:fixed; inset:0; z-index:84; background:rgba(10,12,24,.19); overscroll-behavior:contain;
  padding:calc(var(--safe-top,0px) + 10px) calc(var(--safe-right,0px) + 12px) calc(var(--safe-bottom,0px) + 10px) calc(var(--safe-left,0px) + 12px); }
.choice-menu { position:absolute; width:min(248px,calc(100% - var(--safe-left,0px) - var(--safe-right,0px) - 24px));
  border-radius:22px; padding:6px; outline:none; overscroll-behavior:contain; overflow-y:auto; }
.choice-menu button { display:flex; width:100%; min-height:46px; align-items:center; padding:6px 13px; gap:12px;
  border-radius:15px; text-align:left; font-size:16px; line-height:1.38; font-variant-numeric:tabular-nums; position:relative; }
.choice-menu button.divider { margin-top:9px; }
.divider::before { content:""; position:absolute; top:-5px; left:10px; right:10px; height:1px; background:var(--hairline); }
.choice-menu button[aria-checked=true] { background:rgba(var(--accent-rgb),.12); color:var(--phone-ink); font-weight:620; }
.choice-menu button:focus-visible,.choice-menu button:active { background:var(--bg-subtle); outline:none; }
.choice-menu svg { margin-left:auto; font-size:20px; flex:none; }
.sort-menu { max-width:232px; padding:8px; border-radius:32px; }
.sort-menu button { border-radius:22px; padding-inline:17px; }
.sort-menu button[aria-checked=true]:not(:active,:focus-visible) { background:transparent; color:inherit; font-weight:550; }
.sort-menu svg { color:var(--phone-ink); }
.choice-menu i { width:17px; height:17px; border-radius:50%; box-shadow:inset 0 0 0 1px var(--hairline); }
.choice-fade-enter-active,.choice-fade-leave-active { transition:opacity .19s; }
.choice-fade-enter-active .choice-menu,.choice-fade-leave-active .choice-menu { transition:transform .19s cubic-bezier(.22,.86,.25,1); }
.choice-fade-enter-from,.choice-fade-leave-to { opacity:0; }
.choice-fade-enter-from .choice-menu,.choice-fade-leave-to .choice-menu { transform:scale(.83); }
.choice-fade-enter-from .sort-menu,.choice-fade-leave-to .sort-menu { transform:translateY(-26px) scale(.28,.22); border-radius:50px; }
.still,.still .choice-menu { transition:none; }
@media (prefers-reduced-motion:reduce) { .choice-layer,.choice-layer .choice-menu { transition:none; } }
</style>
