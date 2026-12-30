<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { Icon } from '@iconify/vue';
import iconMic from '@iconify/icons-tabler/microphone-2';
import iconMusic from '@iconify/icons-tabler/music';
import iconLoader from '@iconify/icons-tabler/loader-2';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import { useDesktopText } from '../desktopText';
import { isEditableKeyboardTarget } from '../useDesktopShortcuts';

defineProps<{ open: boolean }>();
defineEmits<{ toggle: [] }>();

const player = usePlayerStore();
const ui = useUiStore();
const tr = useDesktopText();
const mix = computed(() => player.karaoke);
const netease = computed(() => player.currentSong?.platform === 'netease');
const active = computed(() => mix.value.status === 'active');
const loading = computed(() => mix.value.status === 'loading');
const title = computed(() => tr('K 歌', 'K 歌', 'Karaoke'));
const failureHint = computed(() => {
  if (netease.value && (mix.value.failure === 'source' || mix.value.failure === 'version')) {
    return tr('该歌曲暂不支持', '此歌曲暫不支援', 'Karaoke unavailable for this song');
  }
  switch (mix.value.failure) {
    case 'access': return tr('暂无此曲伴奏的播放权限', '暫無此曲伴奏的播放權限', 'No access to this backing track');
    case 'version': return tr('伴奏与当前歌曲版本不符', '伴奏與目前歌曲版本不符', 'Backing track version mismatch');
    case 'network': return tr('网络异常，无法加载伴奏', '網路異常，無法載入伴奏', 'Network error loading backing track');
    case 'decode': return tr('双音轨解码失败', '雙音軌解碼失敗', 'Could not decode both tracks');
    case 'timeout': return tr('准备伴奏超时', '準備伴奏逾時', 'Backing track setup timed out');
    case 'incomplete': return tr('双音轨文件不完整', '雙音軌檔案不完整', 'Incomplete dual audio file');
    case 'stale': return tr('当前播放状态已更改', '目前播放狀態已變更', 'Playback state changed');
    default: return tr('此曲伴奏暂不可用', '此曲伴奏暫不可用', 'Backing track unavailable');
  }
});
const presets = computed(() => [
  { vocal: 100, label: tr('原唱', '原唱', 'Original') },
  { vocal: 30, label: tr('伴唱', '伴唱', 'Guide') },
  { vocal: 0, label: tr('伴奏', '伴奏', 'Backing') },
]);
const vocal = computed(() => mix.value.holding ? 100 : mix.value.vocal);
const accompaniment = computed(() => mix.value.holding ? 100 : mix.value.accompaniment);
const selected = computed(() => accompaniment.value === 100
  ? presets.value.find(preset => preset.vocal === vocal.value) : undefined);
const levels = computed(() => [
  { id: 'vocal', label: tr('人声音量', '人聲音量', 'Vocals'), icon: iconMic, value: vocal.value },
  { id: 'accompaniment', label: tr('伴奏音量', '伴奏音量', 'Accompaniment'), icon: iconMusic, value: accompaniment.value },
]);

function adjust(id: string, e: Event) {
  const percent = (e.currentTarget as HTMLInputElement).valueAsNumber;
  if (id === 'vocal') void player.setKaraokeMix(percent, accompaniment.value);
  else void player.setKaraokeMix(vocal.value, percent);
}

function holdOriginal(e: KeyboardEvent) {
  if (!active.value || ui.lyricPosterSong || e.defaultPrevented || e.isComposing ||
    e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'v') return;
  // A range keeps focus after a drag. V should still work there, never in a text field.
  if (isEditableKeyboardTarget(e.target) && !(e.target as HTMLElement).matches?.('[data-karaoke-slider]')) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!e.repeat && !mix.value.holding) void player.holdKaraokeOriginal(true);
}

function releaseOriginal() {
  if (mix.value.holding) void player.holdKaraokeOriginal(false);
}

function onKeyUp(e: KeyboardEvent) {
  if (e.key.toLowerCase() === 'v' || e.code === 'KeyV') releaseOriginal();
}

// Keep the shortcut active with the panel closed. The stage only mounts us in KTV.
onMounted(() => {
  window.addEventListener('keydown', holdOriginal, { capture: true });
  window.addEventListener('keyup', onKeyUp, { capture: true });
  window.addEventListener('blur', releaseOriginal);
  document.addEventListener('visibilitychange', releaseOriginal);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', holdOriginal, { capture: true });
  window.removeEventListener('keyup', onKeyUp, { capture: true });
  window.removeEventListener('blur', releaseOriginal);
  document.removeEventListener('visibilitychange', releaseOriginal);
  releaseOriginal();
  if (mix.value.status !== 'off') void player.exitKaraoke();
});
</script>

<template>
  <button
    type="button" class="karaoke-toggle dt-spring-press" data-karaoke-trigger
    :class="{ active, open, holding: mix.holding }" :aria-expanded="open" :aria-label="title" :title="title"
    :aria-controls="open ? 'stage-karaoke-mix' : undefined"
    @mousedown.stop @keydown.space.stop @click.stop="$emit('toggle')"
  >
    <Icon :icon="loading ? iconLoader : iconMic" :class="{ 'motion-safe:animate-spin': loading }" />
    <span>{{ active && selected ? selected.label : title }}</span>
  </button>
  <Transition name="dt-popover">
    <section
      v-if="open" id="stage-karaoke-mix" data-stage-karaoke-panel class="karaoke-panel dt-popover-origin-tr"
      :aria-label="title" @mousedown.stop @click.stop @keydown.space.stop
    >
      <div class="panel-top">
        <strong>{{ title }}</strong>
        <span>{{ netease ? tr('酷狗双音轨与逐字歌词', '酷狗雙音軌與逐字歌詞', 'KuGou audio & lyrics') : tr('酷狗双音轨', '酷狗雙音軌', 'KuGou dual audio') }}</span>
        <button v-if="active || loading" type="button" data-karaoke-exit @click="player.exitKaraoke()">
          {{ loading ? tr('取消', '取消', 'Cancel') : tr('退出 K 歌', '退出 K 歌', 'Exit karaoke') }}
        </button>
      </div>
      <div class="presets" role="group" :aria-label="tr('演唱模式', '演唱模式', 'Vocal mix')">
        <button
          v-for="preset in presets" :key="preset.vocal" type="button" :data-karaoke-preset="preset.vocal"
          :aria-pressed="(active || loading) && selected?.vocal === preset.vocal" :disabled="mix.holding"
          @click="player.setKaraokeMix(preset.vocal, 100)"
        >{{ preset.label }}</button>
      </div>
      <label v-for="level in levels" :key="level.id" class="level">
        <Icon :icon="level.icon" />{{ level.label }}<span>{{ level.value }}%</span>
        <input
          type="range" min="0" max="100" step="1" :value="level.value" :disabled="mix.holding"
          :data-karaoke-slider="level.id" :aria-label="level.label" :aria-valuetext="level.value + '%'"
          :style="{ '--fill': level.value + '%' }" @input="adjust(level.id, $event)"
        />
      </label>
      <div class="hint" role="status">
        <template v-if="active">
          {{ mix.holding ? tr('松开', '鬆開', 'Release') : tr('按住', '按住', 'Hold') }} <kbd>V</kbd>
          {{ mix.holding ? tr('恢复之前的音量', '恢復之前的音量', 'to resume your mix') : tr('临时恢复原唱', '暫時恢復原唱', 'to hear the original') }}
        </template>
        <template v-else-if="loading">{{ tr('正在准备双音轨…', '正在準備雙音軌…', 'Preparing stems…') }}</template>
        <template v-else-if="mix.status === 'unavailable'">
          {{ failureHint }}
          <button type="button" @click="player.setKaraokeMix(vocal, accompaniment)">{{ tr('重试', '重試', 'Retry') }}</button>
        </template>
        <template v-else>{{ tr('选择模式或调节音量即可开启 K 歌', '選擇模式或調節音量即可開啟 K 歌', 'Choose a mix or adjust a slider to start.') }}</template>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.karaoke-toggle, .karaoke-panel button {
  border: 0;
  color: inherit;
  background: transparent;
  cursor: pointer;
  font-weight: 600;
  transition: background-color .15s, color .15s;
}
.karaoke-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 36px;
  padding: 0 13px;
  font-size: 12px;
  white-space: nowrap;
  border-radius: 99px;
  border: 1px solid #ffffff2b;
  background: #ffffff1a;
  backdrop-filter: blur(24px);
}
.karaoke-toggle svg, .level svg { width: 16px; height: 16px; }
.karaoke-toggle:hover, .karaoke-toggle.open { background: #ffffff35; }
.karaoke-toggle.active, .karaoke-panel .presets [aria-pressed="true"] {
  background: white;
  color: #151626;
  box-shadow: 0 2px 8px #0003;
}
.karaoke-toggle.holding, .karaoke-panel .hint kbd { background: #cdf6ff; color: #102632; }
@container stage-hud (max-width: 780px) {
  .karaoke-toggle { width: 36px; padding: 0; }
  .karaoke-toggle span { display: none; }
}
.karaoke-panel {
  position: absolute;
  top: 60px;
  right: 20px;
  z-index: 70;
  width: min(316px, calc(100vw - 40px));
  max-height: calc(100vh - 92px);
  overflow: auto;
  padding: 16px 18px 13px;
  border-radius: 20px;
  border: 1px solid #ffffff29;
  background: linear-gradient(140deg, #ffffff0e, transparent 60%), #10121de8;
  backdrop-filter: blur(30px) saturate(135%);
  box-shadow: 0 18px 48px #0005, inset 0 1px #ffffff0a;
  color: #fff;
  font-size: 13px;
  font-weight: 500;
}
.panel-top, .hint { display: flex; align-items: center; gap: 8px; }
.panel-top { min-height: 26px; }
.panel-top strong { font-size: 16px; }
.panel-top span, .hint { font-size: 12px; color: #ffffffbd; }
.panel-top button, .hint button { padding: 4px 8px; border-radius: 8px; font-size: 12px; margin-left: auto; }
.panel-top button { background: #ffffff12; }
.karaoke-panel button:hover:not(:disabled,[aria-pressed="true"]) { background: #ffffff21; color: white; }
.presets {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin: 14px 0;
  border-radius: 12px;
  padding: 3px;
  gap: 2px;
  background: #ffffff12;
}
.presets button { height: 30px; border-radius: 9px; }
.level { display: grid; grid-template-columns: auto 1fr auto; gap: 4px 7px; align-items: center; }
.level + .level { margin-top: 9px; }
.level span { font-variant-numeric: tabular-nums; font-size: 12px; }
.level svg, .level span { color: #ffffffc9; }
.level input {
  grid-column: 1 / -1;
  width: 100%;
  height: 20px;
  appearance: none;
  cursor: pointer;
  background: transparent;
  margin: 0;
}
.level input::-webkit-slider-runnable-track {
  height: 5px;
  background: linear-gradient(to right, #fff var(--fill), #ffffff32 var(--fill));
  border-radius: 99px;
}
.level input::-webkit-slider-thumb {
  appearance: none;
  margin-top: -4.5px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: white;
  box-shadow: 0 1px 5px #0005;
}
.karaoke-panel :disabled { cursor: default; }
.hint { min-height: 32px; padding-top: 10px; margin-top: 10px; gap: 5px; border-top: 1px solid #ffffff21; }
.hint kbd { font: 650 11px/18px system-ui; border-radius: 5px; padding: 0 6px; }
</style>
