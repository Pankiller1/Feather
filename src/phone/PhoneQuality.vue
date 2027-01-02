<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import check from '@iconify/icons-tabler/check';
import { useSettingsStore } from '@/stores/settings';
import { usePlayerStore } from '@/stores/player';
import { echoSystem } from '@/native/echoSystem';
import { formatQualityShortName } from '@/services/playback/urlResolver';
import type { AudioQuality } from '@/types/music';

const emit = defineEmits<{ close: [] }>();
const player = usePlayerStore();
const settings = useSettingsStore();
const presets = [['flat','原声'], ['vocal','人声'], ['bass','低音'], ['live','现场']] as const;
function listen(id: typeof presets[number][0]) {
  settings.applyEqPreset(id);
  echoSystem.haptic('selection');
}
const options = [
  ['high', '母带', 'Hi-Res'], ['flac', '无损', 'FLAC'],
  ['320', '高品', '320 kbps'], ['128', '标准', '128 kbps'],
] as const;
const spec = computed(() => {
  const s = player.activeAudioSpec;
  return s && [s.codec, s.sampleRate && s.sampleRate / 1000 + ' kHz',
    s.bitDepth && s.bitDepth + ' bit', s.bitrateKbps && s.bitrateKbps + ' kbps'].filter(Boolean).join(' · ');
});
const locked = computed(() => player.isResolving || ['active','loading'].includes(player.karaoke.status));
function available(id: AudioQuality) {
  return !player.availableQualities.length || player.availableQualities.includes(id);
}
function choose(id: AudioQuality) {
  if (locked.value || !available(id)) return;
  if (player.selectQualityForCurrentTrack(id)) {
    echoSystem.haptic('selection');
    emit('close');
  }
}
</script>

<template>
  <div class="quality">
    <b>当前播放 · {{ player.sourceTag || (player.activeStreamQuality ? formatQualityShortName(player.activeStreamQuality) : '待确认') }}</b>
    <small v-if="spec">{{ spec }}</small>
    <h3>听感预设</h3>
    <div class="presets" role="group" aria-label="听感预设">
      <button v-for="[id, name] in presets" :key="id" :aria-pressed="settings.eqPreset === id" @click="listen(id)">{{ name }}</button>
    </div>
    <h3>播放音质</h3>
    <section>
      <button v-for="[id, name, format] in options" :key="id" :aria-pressed="player.preferredQuality === id"
        :disabled="locked || !available(id)" @click="choose(id)">
        {{ name }} <span>{{ format }}</span>
        <small v-if="!available(id)">本曲不可用</small>
        <small v-else-if="player.activeStreamQuality === id">实播</small>
        <Icon v-if="player.preferredQuality === id" :icon="check" />
      </button>
    </section>
    <p v-if="locked">加载或 K 歌期间暂时无法切换音质。</p>
    <p v-else-if="player.qualityCapReason">{{ player.qualityCapReason }}</p>
    <p v-else-if="player.activeStreamQuality && player.activeStreamQuality !== player.preferredQuality">当前音源未提供首选音质，可点选首选档位重试。</p>
    <p>勾选的是优先音质，切换后从当前进度继续。</p>
  </div>
</template>

<style scoped>
.quality { padding-bottom:8px; }
b { font-size:15px; color:var(--ink); }
small,p { display:block; color:var(--text-secondary); font-size:13px; margin-top:5px; line-height:1.5; }
h3 { margin:18px 0 8px; color:var(--text-secondary); font-size:13px; }
.presets { display:flex; padding:4px; border-radius:16px; background:var(--bg-subtle); }
.presets button { flex:1; min-height:44px; justify-content:center; border:0; font-size:15px; border-radius:13px; }
.presets button[aria-pressed=true] { background:var(--bg-card); box-shadow:0 1px 5px #0001; }
section { background:var(--bg-subtle); padding:0 15px; border-radius:18px; margin:0 0 12px; }
button { display:flex; align-items:center; width:100%; min-height:56px; font-size:16px; font-weight:600; gap:9px; }
button + button { border-top:1px solid var(--hairline); }
button span { margin-right:auto; color:var(--text-secondary); font-size:13px; font-weight:400; }
button small { margin:0; font-weight:500; }
button:disabled { opacity:.55; }
button[aria-pressed=true],svg { color:var(--ink); }
svg { font-size:20px; }
</style>
