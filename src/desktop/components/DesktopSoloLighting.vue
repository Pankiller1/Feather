<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import { Icon } from '@iconify/vue';
import iconDice from '@iconify/icons-tabler/dice';
import iconReset from '@iconify/icons-tabler/rotate-clockwise';
import iconClose from '@iconify/icons-tabler/x';
import { useSettingsStore } from '@/stores/settings';
import { randomSoloLighting, SOLO_LIGHT_CONTROLS, soloLightingOf, type SoloLighting } from '@/utils/soloLighting';
import { useDesktopText } from '../desktopText';

const tr = useDesktopText();
const settings = useSettingsStore();
const preview = defineModel<SoloLighting>();
defineEmits<{ close: [] }>();
const lighting = computed(() => preview.value ?? settings.soloLighting);
const labels = computed(() => ({
  angle: tr('光线偏角', '光線偏角', 'Light angle'),
  length: tr('倒影纵向长度', '倒影縱向長度', 'Reflection length'),
  brightness: tr('倒影亮度', '倒影亮度', 'Reflection brightness'),
}));

function display(key: keyof SoloLighting) {
  const n = lighting.value[key];
  if (key === 'angle') return (n > 0 ? '+' : '') + n + '°';
  return key === 'length' ? n.toFixed(2) + '×' : n + '%';
}

// Keep dragging local to the stage. Commit once on release or if closed mid-drag.
function adjust(key: keyof SoloLighting, event: Event) {
  preview.value = { ...lighting.value, [key]: (event.target as HTMLInputElement).valueAsNumber };
}
function commit(value = preview.value) {
  if (value) settings.soloLighting = soloLightingOf(value);
  preview.value = undefined;
}
onBeforeUnmount(() => commit());
</script>

<template>
  <div class="solo-lighting" role="group" :aria-label="tr('聚光灯与倒影','聚光燈與倒影','Spotlight and reflection')"
    data-lyric-appearance-popover data-solo-lighting @mousedown.stop @touchstart.stop @click.stop @keydown.stop>
    <div class="tools">
      <strong>{{ tr('聚光灯与倒影','聚光燈與倒影','Spotlight & reflection') }}</strong>
      <button type="button" @click="commit(randomSoloLighting(lighting))">
        <Icon :icon="iconDice" />{{ tr('随机','隨機','Random') }}
      </button>
      <button type="button" data-lyric-appearance-reset @click="commit(soloLightingOf())">
        <Icon :icon="iconReset" />{{ tr('默认','預設','Reset') }}
      </button>
      <button type="button" class="close" :aria-label="tr('关闭','關閉','Close')" @click="$emit('close')">
        <Icon :icon="iconClose" />
      </button>
    </div>
    <label v-for="(limits, key) in SOLO_LIGHT_CONTROLS" :key="key">
      <span>{{ labels[key] }}</span>
      <output aria-hidden="true">{{ display(key) }}</output>
      <input type="range" :min="limits.min" :max="limits.max" :step="limits.step"
        :value="lighting[key]" :aria-valuetext="display(key)" :aria-label="labels[key]"
        :data-solo-control="key" :class="{ centered: key === 'angle' }"
        :style="{ '--progress': (lighting[key] - limits.min) * 100 / (limits.max - limits.min) + '%' }"
        @input="adjust(key, $event)" @change="commit()" />
    </label>
  </div>
</template>

<style scoped>
.solo-lighting {
  width: min(322px, calc(100vw - 32px));
  padding: 13px 16px 10px;
  background: rgb(18 22 35 / 93%);
  backdrop-filter: blur(28px);
  border: 1px solid #ffffff28;
  box-shadow: 0 12px 48px #0004;
  border-radius: 21px;
  color: white;
  font-size: 12px;
}
.tools, button { display:flex; align-items:center; gap:5px; }
.tools { padding-bottom:10px; border-bottom:1px solid #ffffff20; }
strong { flex:1; font-size:13px; line-height:1.2; }
button {
  background:#ffffff18; color:#ffffffe8; border:none; border-radius:20px;
  font-size:11px; height:27px; padding:0 9px; cursor:pointer;
}
button:hover { background:#ffffff32; }
button svg { width:14px; height:14px; }
.close { width:27px; padding:0; justify-content:center; }
label { margin-top:10px; display:grid; grid-template-columns:1fr auto; align-items:center; color:#ffffffd9; }
output { font-variant-numeric:tabular-nums; color:white; font-weight:600; }
input {
  grid-column:1 / -1;
  appearance:none; width:100%; height:24px; cursor:pointer;
  background:linear-gradient(to right,white var(--progress),#ffffff38 var(--progress)) center / 100% 4px no-repeat;
}
input.centered {
  background:
    linear-gradient(white, white) center / 2px 10px no-repeat,
    linear-gradient(to right,#ffffff38 min(50%, var(--progress)),white min(50%, var(--progress)),
      white max(50%, var(--progress)),#ffffff38 max(50%, var(--progress))) center / 100% 4px no-repeat;
}
input::-webkit-slider-thumb { appearance:none; width:14px; height:14px; border-radius:50%; background:white; box-shadow:0 1px 5px #0005; }
input::-moz-range-thumb { width:14px; height:14px; border:none; border-radius:50%; background:white; }

/* Keep the panel above both lyric rows in a short desktop window. */
@media (max-height: 940px) {
  .solo-lighting {
    display:grid;
    grid-template-columns:repeat(3, minmax(0, 1fr));
    gap:8px 24px;
    width:min(720px, calc(100vw - 40px));
    padding-block:10px 6px;
  }
  .tools { grid-column:1 / -1; padding:0; border:0; }
  label { margin:0; }
}
</style>
