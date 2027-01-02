<script setup lang="ts">
import { computed } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import { tauriInvoke } from '@/platform/runtime';
import DesktopSegmentedGlider from '../components/DesktopSegmentedGlider.vue';
import { useDesktopText } from '../desktopText';
import { sizes } from './companion';

const tr = useDesktopText();
const settings = useSettingsStore();
const ui = useUiStore();
const pet = computed(() => settings.xiaoyu);
const title = computed(() => tr('在桌面显示小羽', '在桌面顯示小羽', 'Show Xiaoyu on the desktop'));
const sizeLabel = computed(() => tr('桌宠大小', '桌寵大小', 'Pet size'));
const sizeOptions = computed(() => [
  tr('小', '小', 'Small'), tr('中', '中', 'Medium'), tr('大', '大', 'Large'),
].map((label, i) => ({ id: String(sizes[i]), label })));
const options = computed(() => [
  ['alwaysOnTop', tr('始终置顶', '永遠置頂', 'Always on top')],
  ['announce', tr('飞羽报幕', '飛羽報幕', 'Feather announcements')],
  ['quiet', tr('安静模式', '安靜模式', 'Quiet mode')],
  ['clickThrough', tr('鼠标穿透', '滑鼠穿透', 'Click-through')],
  ['autoHide', tr('全屏或沉浸时隐藏', '全螢幕或沉浸時隱藏', 'Hide in fullscreen or on stage')],
] as const);
function chooseSize(id: string) {
  pet.value.size = sizes.find(n => String(n) === id) ?? 192;
}
async function reset() {
  try { await tauriInvoke('echo_sys_xiaoyu_reset'); }
  catch { ui.showToast(tr('无法重置小羽的位置', '無法重設小羽的位置', 'Could not reset Xiaoyu’s position')); }
}
</script>

<template>
  <div class="dt-settings-group pet-prefs" @keydown.space.stop>
    <div class="dt-settings-row">
      <div class="copy">
        <strong>{{ title }}</strong>
        <p v-if="pet.enabled && pet.clickThrough">{{ tr('鼠标会穿过小羽。要恢复互动，请在这里关闭鼠标穿透。', '滑鼠會穿過小羽。要恢復互動，請在這裡關閉滑鼠穿透。', 'Turn off click-through here to interact with Xiaoyu again.') }}</p>
        <p v-else-if="pet.enabled">{{ tr('单击摸头，长按拖动，双击播放或暂停。滚轮调音量，右键打开菜单。', '按一下摸頭，長按拖曳，按兩下播放或暫停。滾輪調音量，右鍵開啟選單。', 'Click to pet, drag to move, double-click to play or pause. Scroll for volume, right-click for more.') }}</p>
        <p v-else>{{ tr('慢歌时轻摇，快歌时踩拍。换首歌，看看小羽怎么回应。', '慢歌時輕搖，快歌時踩拍。換首歌，看看小羽怎麼回應。', 'Xiaoyu sways to slow songs and taps along to faster ones. Try switching tracks to see how Xiaoyu reacts.') }}</p>
      </div>
      <button type="button" role="switch" class="dt-switch" :class="{ 'is-on': pet.enabled }"
        :aria-label="title" :aria-checked="pet.enabled" @click="pet.enabled = !pet.enabled"><span class="dt-switch-thumb" /></button>
    </div>
    <template v-if="pet.enabled">
      <div class="dt-settings-row">
        <strong>{{ sizeLabel }}</strong>
        <div class="size-options">
          <button type="button" class="reset" @click="reset">{{ tr('重置位置', '重設位置', 'Reset position') }}</button>
          <DesktopSegmentedGlider :aria-label="sizeLabel" role="group" :model-value="String(pet.size)"
            :options="sizeOptions" @update:model-value="chooseSize" />
        </div>
      </div>
      <div class="dt-settings-row opts">
        <div v-for="[id, label] in options" :key="id" class="opt">
          <strong>{{ label }}</strong>
          <button type="button" role="switch" class="dt-switch" :class="{ 'is-on': pet[id] }"
            :aria-checked="pet[id]" :aria-label="label" @click="pet[id] = !pet[id]"><span class="dt-switch-thumb" /></button>
        </div>
        <p v-if="pet.announce && !pet.quiet">{{ tr('切歌时，小羽会拔下一根羽毛，展示歌名和歌手。默认显示 3 秒，长文字滚动时会自动延长。', '切歌時，小羽會拔下一根羽毛，顯示歌名和歌手。預設顯示 3 秒，長文字捲動時會自動延長。', 'When the track changes, Xiaoyu plucks a feather to show the title and artist for 3 seconds, or longer when the text scrolls.') }}</p>
        <p v-if="pet.quiet">{{ tr('安静时只保留轻微动作，暂停跳动和报幕。', '安靜時只保留輕微動作，暫停跳動和報幕。', 'Quiet mode keeps movements small and disables hops and announcements.') }}</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pet-prefs { color: var(--text-primary); container-type: inline-size; }
.copy { flex: 1; min-width: 0; }
strong { font-size: 13.5px; font-weight: 500; }
p { margin-top: 3px; font-size: 11.5px; color: var(--text-secondary); line-height: 1.55; }
.size-options, .opt { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
.reset { font-size: 12px; color: var(--accent); cursor: pointer; }
.opts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 36px; }
.opts p { grid-column: 1 / -1; }
@container (max-width: 470px) {
  .opts { grid-template-columns: 1fr; }
  .size-options { flex-wrap: wrap; }
}
</style>
