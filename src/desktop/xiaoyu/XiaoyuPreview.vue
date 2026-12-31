<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Icon } from '@iconify/vue';
import playIcon from '@iconify/icons-tabler/player-play-filled';
import pauseIcon from '@iconify/icons-tabler/player-pause-filled';
import repeatIcon from '@iconify/icons-tabler/repeat';
import { useDesktopText } from '../desktopText';
import { routine, type Preview, type XiaoyuAction } from './motion';
import XiaoyuCharacter from './XiaoyuCharacter.vue';

defineProps<{ dark: boolean }>();
const tr = useDesktopText();
const labels = computed<Record<XiaoyuAction, string>>(() => ({
  idle: tr('张望', '張望', 'Look around'),
  listen: tr('轻摇', '輕搖', 'Sway'),
  groove: tr('踩拍', '踩拍', 'Tap feet'),
  sing: tr('哼唱', '哼唱', 'Hum'),
  switch: tr('切歌', '切歌', 'New song'),
  skip: tr('连续切歌', '連續切歌', 'Skipping'),
  favorite: tr('收藏', '收藏', 'Like'),
  encore: tr('单曲循环', '單曲循環', 'Repeat'),
  hop: tr('小跳', '小跳', 'Hop'),
  rest: tr('歇一歇', '歇一歇', 'Rest'),
  sleep: tr('打盹', '打盹', 'Doze'),
  wake: tr('伸懒腰', '伸懶腰', 'Stretch'),
}));
const mode = ref<Preview>('auto');
const current = ref<XiaoyuAction>('idle');
const running = ref(false);
const replay = ref(0);
const toggleLabel = computed(() => running.value
  ? tr('暂停预览', '暫停預覽', 'Pause preview')
  : tr('继续预览', '繼續預覽', 'Resume preview'));
function select(action: Preview) {
  mode.value = action;
  replay.value++;
  running.value = true;
}
let preference: MediaQueryList | undefined;
function followMotion() { running.value = !preference?.matches; }
onMounted(() => {
  preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  followMotion();
  preference?.addEventListener('change', followMotion);
});
onBeforeUnmount(() => preference?.removeEventListener('change', followMotion));
</script>

<template>
  <div class="dt-settings-group xy-preview" :class="{ 'is-dark': dark }" data-xiaoyu-preview @keydown.space.stop>
    <div class="xy-perch" role="img" :aria-label="tr('戴着红耳机的小羽', '戴著紅耳機的小羽', 'Xiaoyu in red headphones')">
      <XiaoyuCharacter :mode="mode" :running="running" :replay="replay" @action="current = $event">
        <template #fallback>{{ tr('预览载入失败', '預覽載入失敗', 'Could not load preview') }}</template>
      </XiaoyuCharacter>
    </div>
    <div class="xy-controls">
      <div class="xy-title">
        <div>
          <h3>{{ tr('小羽', '小羽', 'Xiaoyu') }}</h3>
          <p>{{ tr('银喉长尾山雀', '銀喉長尾山雀', 'Long-tailed tit') }}</p>
        </div>
        <button type="button" class="xy-loop" :aria-pressed="mode === 'auto'"
          @click="select(mode === 'auto' ? current : 'auto')">
          <Icon :icon="repeatIcon" width="15" />{{ tr('轮播', '輪播', 'Cycle') }}
        </button>
        <button type="button" class="xy-toggle" :aria-label="toggleLabel" :title="toggleLabel" @click="running = !running">
          <Icon :icon="running ? pauseIcon : playIcon" width="14" />
        </button>
      </div>
      <div class="xy-grid" role="group" :aria-label="tr('动作预览', '動作預覽', 'Motion preview')">
        <button v-for="[id] in routine" :key="id" type="button" :data-motion="id"
          :aria-pressed="current === id" @click="select(id)">{{ labels[id] }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.xy-preview {
  container-type: inline-size;
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  color: var(--text-primary);
  background: radial-gradient(ellipse 60% 135% at 17% 90%, #f7bba348, transparent),
    linear-gradient(112deg, #fff0de, transparent 66%), var(--dt-canvas-bg);
}
.xy-preview.is-dark {
  background: radial-gradient(ellipse 62% 148% at 18% 86%, #ad686c4d, transparent),
    linear-gradient(112deg, #41333b, transparent 66%), var(--dt-canvas-bg);
}
.xy-perch {
  width: 41%;
  max-width: 335px;
  display: grid;
  place-items: center;
  min-height: 164px;
}
.xy-controls { flex: 1; padding: 22px 26px 22px 8px; min-width: 0; }
.xy-title { display: flex; align-items: center; gap: 8px; margin-bottom: 17px; }
.xy-title div { margin-right: auto; }
h3 { font-size: 21px; font-weight: 670; letter-spacing: -.02em; line-height: 1.3; }
p { font-size: 12px; color: var(--text-secondary); margin-top: 3px; }
button {
  display: inline-flex; justify-content: center; align-items: center; gap: 4px;
  border-radius: 9px; min-height: 32px; padding: 4px 7px;
  font-size: 12px; line-height: 1.4; cursor: pointer;
  background: var(--dt-hover-row);
}
button:hover { box-shadow: inset 0 0 0 1px var(--dt-hairline); }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.xy-loop { border-radius: 18px; padding-inline: 10px; }
.xy-toggle { border-radius: 50%; width: 32px; }
.xy-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.xy-grid button { min-height: 36px; font-size: 13px; }
.xy-grid button[aria-pressed="true"] { color: white; background: #d6293d; font-weight: 600; }
.xy-loop[aria-pressed="true"] { color: #b5172a; background: #ff526a1f; }
.is-dark .xy-loop[aria-pressed="true"] { color: #ffa4af; }
@container (max-width: 555px) {
  .xy-perch { width: 220px; }
  .xy-controls { flex: 0 0 100%; padding: 0 18px 18px; }
  .xy-title { margin-bottom: 12px; }
}
@container (max-width: 385px) {
  .xy-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
