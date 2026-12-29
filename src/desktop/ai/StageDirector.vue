<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';
import { useDesktopText } from '../desktopText';
import { useDesktopStore } from '../desktopState';
import { useIntelligence } from './service';
import { directorInput, directorTask, parseDirection, stageTint, type Direction, type Scene } from './director';
import { aiError } from './client';

const props = defineProps<{ track: string; duration: number; plan?: Direction; scene?: Scene; modeLabel: string }>();
defineEmits<{ seek: [ms: number] }>();
const ai = useIntelligence();
const player = usePlayerStore();
const desktop = useDesktopStore();
const { effectiveLocale } = useI18n();
const tr = useDesktopText();
const brief = ref('');
const error = ref('');
watch(() => props.track, () => { brief.value = ''; error.value = ''; });

async function direct() {
  const song = player.currentSong;
  if (!song || !props.duration) return;
  const id = props.track;
  const seconds = Math.ceil(props.duration / 1000);
  const input = directorInput(song, desktop.immersiveMode, seconds, player.lyrics, ai.settings.lyrics, brief.value);
  error.value = '';
  try {
    await ai.generate('director', effectiveLocale.value, directorTask, input, (current, output) => ({
      ...current, directions: { ...current.directions, [id]: parseDirection(output, seconds) },
    }), id);
  } catch (err) { if (props.track === id) error.value = aiError(err, tr); }
}
async function restore() {
  try { await ai.removeDirection(props.track); }
  catch (err) { error.value = aiError(err, tr); }
}
function timestamp(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}
</script>

<template>
  <div class="director" data-stage-director @mousedown.stop @click.stop @keydown.stop.exact.enter>
    <div class="eyebrow">{{ tr('AI 舞台导演', 'AI 舞台導演', 'AI stage director') }} · {{ modeLabel }}</div>
    <h3>{{ plan?.name || player.currentSong?.title }}</h3>
    <div v-if="plan" class="cues">
      <button v-for="item in plan.scenes" :key="item.start" :aria-current="scene === item"
        @click="$emit('seek', item.start * 1000)">
        <i :style="{ background: stageTint(item) }" /><time>{{ timestamp(item.start) }}</time>
        <span>{{ item.label }}</span>
        <small>{{ item.light }}%</small>
      </button>
    </div>
    <textarea v-model="brief" maxlength="300" rows="2"
      :aria-label="tr('灯光要求', '燈光要求', 'Lighting brief')"
      :placeholder="tr('可选，例如前奏用深蓝，副歌渐暖，尾声收暗', '選填，例如前奏用深藍，副歌漸暖，尾聲收暗', 'Optional. Indigo intro, warm chorus, dim outro.')" />
    <p>{{ ai.settings.lyrics
      ? tr('发送曲目信息、要求及歌词片段。', '傳送曲目資訊、要求及歌詞片段。', 'Shares track details, brief and lyric excerpts.')
      : tr('发送曲目信息、要求及歌词时间，不含歌词正文。', '傳送曲目資訊、要求及歌詞時間，不含歌詞正文。', 'Shares track details, brief and timing. No lyric text.') }}
      {{ tr('仅用于本曲当前舞台。', '僅用於本曲目前舞台。', 'Applies only to this track and stage.') }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <footer>
      <button v-if="plan" :disabled="ai.busy.director" @click="restore">{{ tr('恢复原舞台', '恢復原舞台', 'Restore original') }}</button>
      <button class="create" :disabled="ai.busy.director || !duration" @click="direct">
        {{ ai.busy.director ? tr('编排中…', '編排中…', 'Directing…') : plan ? tr('重新编排', '重新編排', 'Regenerate') : tr('生成灯光编排', '生成燈光編排', 'Generate lighting') }}
      </button>
    </footer>
  </div>
</template>

<style scoped>
.director { position:absolute; top:58px; right:24px; width:min(338px,90vw); max-height:calc(100vh - 128px); overflow:auto; padding:17px; background:#12131dec; color:white; backdrop-filter:blur(24px); border:1px solid #ffffff29; border-radius:19px; box-shadow:0 16px 50px #0005; z-index:70; font-size:13px; font-weight:500 }
h3 { font-size:18px; line-height:1.35; margin:5px 0 14px; overflow-wrap:anywhere }
.eyebrow,p,time,small { font-size:12px; color:#ffffffad }
time { font-variant-numeric:tabular-nums }
p { margin:9px 0; line-height:1.55 }
p[role=alert] { color:#ffaba8 }
.cues { display:grid; gap:3px; margin-bottom:12px }
button { border:0; color:inherit; background:#ffffff12; border-radius:9px; padding:8px 10px; cursor:pointer }
button:disabled { opacity:.55 }
.cues button { display:flex; gap:10px; align-items:center; background:none; text-align:left }
.cues button:hover,.cues button[aria-current=true] { background:#ffffff21 }
.cues span { flex:1; overflow-wrap:anywhere }
i { width:13px; height:13px; border:1px solid #fff3; border-radius:50% }
textarea { width:100%; display:block; user-select:text; font:inherit; resize:none; padding:10px; color:inherit; border:1px solid #ffffff28; border-radius:10px; background:#ffffff0a }
footer { display:flex; gap:8px; margin-top:13px }
.create { background:white; font-weight:650; color:#13151b; flex:1 }
</style>
