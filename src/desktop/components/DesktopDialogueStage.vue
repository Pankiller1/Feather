<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconMusic from '@iconify/icons-tabler/music';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import { useDesktopText } from '../desktopText';
import DesktopDialogueEditor from './DesktopDialogueEditor.vue';
import { loadDialogueRoles, saveDialogueRoles } from '@/services/dialogueRoles';
import { lookupDialogue } from '@/services/dialogueLookup';
import { getScopeRevision } from '@/services/providers/context';
import { enrichDialogue, type DialoguePlan } from '@/utils/dialogueAlignment';
import { applyDialogueRoles, dialoguePalette, dialogueWords, prepareDialogue, type DialogueLine, type DialogueRoles } from '@/utils/dialogueStage';
import { computeWordLuminanceAlpha, findActiveLyricIndex } from '@/utils/lyricClock';
import { resolveLyricFontStack } from '@/utils/lyricCanvasEngine';

const props = defineProps<{ trackKey: string; coverUrl: string; positionMs: number; motion: boolean; hud: boolean }>();
defineEmits<{ seek: [ms: number]; artError: [event: Event] }>();
const player = usePlayerStore();
const settings = useSettingsStore();
const ui = useUiStore();
const tr = useDesktopText();
const automatic = computed(() => prepareDialogue(player.lyrics.lines, player.currentSong));
const roles = shallowRef<DialogueRoles>({});
const plan = shallowRef<DialoguePlan>({});
const enriched = shallowRef<DialogueLine[]>([]);
const lines = computed(() => applyDialogueRoles(enriched.value, roles.value));
const index = computed(() => findActiveLyricIndex(lines.value, props.positionMs, 0));
const ready = ref(false);
const canEdit = computed(() => ready.value && !player.lyricsLoading && !!lines.value.length);
const editing = ref<{ index: number; point?: { x: number; y: number } }>();
const saving = ref(false);
const failed = ref(false);
// The parent keys this component by track, so late reads never affect a new song.
onMounted(async () => {
  if (!props.trackKey) return;
  roles.value = await loadDialogueRoles(props.trackKey);
  ready.value = true;
});
watch(automatic, () => { editing.value = undefined; });
// Keep editor row indices fixed if the background match finishes mid-edit.
watch([automatic, plan, editing, roles], () => {
  if (!editing.value) enriched.value = enrichDialogue(automatic.value, plan.value, roles.value);
}, { immediate: true, flush: 'sync' });
watch([automatic, ready, getScopeRevision, () => player.lyricsLoading], async ([base], _, cleanup) => {
  plan.value = {};
  const song = player.currentSong;
  if (!ready.value || !song || player.lyricsLoading) return;
  let active = true;
  cleanup(() => { active = false; });
  const result = await lookupDialogue(song, player.lyrics, base, props.trackKey, () => active).catch(() => ({}));
  if (active) plan.value = result;
}, { immediate: true });

function openEditor(at = Math.max(0, index.value), event?: MouseEvent) {
  if (!canEdit.value || !lines.value[at] || (event && lines.value[at] === typing.value)) return;
  editing.value = { index: at, point: event && { x: event.clientX, y: event.clientY } };
}
defineExpose({ canEdit, openEditor });

async function updateRoles(next: DialogueRoles) {
  roles.value = next;
  saving.value = true;
  failed.value = false;
  try {
    await saveDialogueRoles(props.trackKey, next);
  } catch {
    if (roles.value !== next) return;
    failed.value = true;
    ui.showToast(tr('对白分配保存失败，请重试', '對白分配儲存失敗，請重試', 'Could not save dialogue. Please retry.'));
  } finally {
    if (roles.value === next) saving.value = false;
  }
}
const typing = computed(() => {
  const next = lines.value[index.value + 1];
  return next && props.positionMs >= next.typingAt ? next : null;
});
const intro = computed(() => index.value < 0 && !typing.value);
const messages = computed(() => {
  const end = index.value + 1 + Number(!!typing.value);
  return lines.value.slice(Math.max(0, end - 14), end);
});
const words = computed(() => props.motion && settings.lyricRenderMode === 'karaoke' && index.value >= 0
  ? dialogueWords(lines.value[index.value]) : []);
const style = computed(() => {
  const colors = dialoguePalette(player.palette);
  return {
    '--received': colors.left, '--sent': colors.right, '--ink': colors.ink,
    '--dialogue-font': resolveLyricFontStack(settings.lyricFontFamily),
    '--size': { standard: 1, large: 1.16, xlarge: 1.32 }[settings.lyricFontSize],
  };
});

// The thread is bottom anchored. Measure the previous message only when a new
// bubble arrives or the typing indicator expands, so wrapped lines push by their real height.
const thread = ref<HTMLElement>();
watch([index, typing], async ([current, dots], [previous, oldDots]) => {
  const el = thread.value;
  if (!el || !props.motion || !player.isPlaying || current < previous || current > previous + 1 ||
      (current === previous && (!dots || oldDots)) || typeof el.animate !== 'function') return;
  const anchor = el.querySelector<HTMLElement>('[aria-current]');
  const top = anchor?.getBoundingClientRect().top;
  const from = oldDots && el.lastElementChild?.getBoundingClientRect();
  await nextTick();
  if (!el.isConnected || !props.motion) return;
  const last = el.lastElementChild as HTMLElement | null;
  if (!last) return;
  const options = { duration: 320, easing: 'cubic-bezier(.2,.75,.25,1)' };
  el.getAnimations().forEach(animation => animation.cancel());
  const shift = anchor?.isConnected && top !== undefined ? Math.max(0, top - anchor.getBoundingClientRect().top) : 0;
  // Counteract the scroll for a reply that expands from an existing typing bubble.
  const transform = from
    ? `translateY(${-shift}px) scale(${from.width / last.offsetWidth}, ${from.height / last.offsetHeight})`
    : 'scale(.62)';
  if (shift) el.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], options);
  last.animate([{ transform }, { transform: 'none' }], options);
});
</script>

<template>
  <section class="dialogue" data-stage-dialogue-view :style="style"
    :class="{ intro, hud, motion, paused: !player.isPlaying || player.isBuffering }">
    <div class="history">
      <div ref="thread" class="thread">
        <button v-for="(line, i) in messages" :key="line.index" type="button"
          :class="['bubble', line.side, { grouped: line.grouped, typing: line === typing }]"
          :disabled="line === typing" :aria-hidden="line === typing || undefined"
          :aria-current="line.index === index ? 'true' : undefined"
          @contextmenu.prevent.stop="openEditor(line.index, $event)"
          @click="$emit('seek', line.startMs)">
          <template v-if="line === typing"><i /><i /><i /></template>
          <template v-else>
            <span class="phrase" dir="auto">
              <template v-if="line.index === index && words.length">
                <span v-for="(word, j) in words" :key="j"
                  :style="{ opacity: computeWordLuminanceAlpha(word, positionMs, .54) }">{{ word.text }}</span>
              </template>
              <template v-else>{{ line.text }}</template>
            </span>
            <span v-if="settings.showRomanization && line.romanization" class="sub" dir="auto">{{ line.romanization }}</span>
            <span v-if="settings.showTranslation && line.translation" class="sub" dir="auto">{{ line.translation }}</span>
          </template>
          <svg v-if="line.side !== 'both' && !messages[i + 1]?.grouped" class="tip" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M7 0Q7 16 0 19Q12 19 20 11L20 0Z" />
          </svg>
        </button>
      </div>
    </div>
    <div v-if="player.currentSong" class="track">
      <div class="art" aria-hidden="true">
        <img v-if="coverUrl" :key="coverUrl" :src="coverUrl" alt="" draggable="false" @error="$emit('artError', $event)" />
        <Icon v-else :icon="iconMusic" />
      </div>
      <div class="caption">
        <strong :title="player.currentSong.title">{{ player.currentSong.title }}</strong>
        <span :title="player.currentSong.artist">{{ player.currentSong.artist }}</span>
      </div>
    </div>
    <DesktopDialogueEditor v-if="editing" :lines="lines" :roles="roles" :saving="saving" :failed="failed"
      :initial="editing.index" :point="editing.point" :active="index" :title="player.currentSong?.title ?? ''"
      @change="updateRoles" @close="editing = undefined" />
  </section>
</template>

<style scoped>
.dialogue {
  position: absolute;
  inset: -64px 0 0;
  overflow: hidden;
  background: linear-gradient(165deg,#07131c36,transparent 62%,#07131c66), linear-gradient(0deg,#06142175,transparent 23%);
  --edge: 3.4vw;
  --thumb: clamp(48px,min(5.8vw,8vh),92px);
  --cover: min(36vw,44vh);
  --foot: max(49px,7.4vh);
}
.history { position: absolute; inset: 0; overflow: clip; }
.hud .history { clip-path: inset(64px 0 0); }
.thread {
  position: absolute;
  bottom: max(94px, 14vh);
  left: 0;
  right: 0;
  margin-inline: auto;
  width: clamp(min(680px,80vw),60vw,105vh);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  font-family: var(--dialogue-font);
  font-size: calc(clamp(18px,min(2.35vw,3.75vh),50px) * var(--size));
  line-height: 1.43;
  font-weight: 500;
  color: var(--ink);
}
.bubble {
  --fill: var(--received);
  position: relative;
  flex: none;
  width: fit-content;
  max-width: 80%;
  margin-top: .95em;
  padding: .46em .88em;
  border: 0;
  border-radius: 1.06em;
  background: var(--fill);
  color: inherit;
  font: inherit;
  text-align: start;
  letter-spacing: .015em;
  box-shadow: 0 .12em .5em #04172718;
  overflow-wrap: anywhere;
  transform-origin: left bottom;
  cursor: pointer;
}
.bubble.right { --fill: var(--sent); align-self: flex-end; transform-origin: right bottom; }
.bubble.both {
  align-self: center;
  transform-origin: center bottom;
  background: linear-gradient(105deg,var(--received) 12%,var(--sent) 88%);
  text-align: center;
}
.bubble.grouped { margin-top: .29em; }
.bubble:focus-visible { outline: 3px solid #fff; outline-offset: 4px; }
.bubble:enabled:hover { filter: brightness(1.04); }
.tip { position:absolute; bottom:0; left:-.22em; height:.83em; width:.83em; fill:var(--fill); }
.right .tip { left:auto; right:-.22em; transform:scaleX(-1); }
.sub { display:block; font-size:.66em; opacity:.76; margin-top:.22em; }
.typing {
  display:flex;
  height:1.88em;
  align-items:center;
  justify-content:center;
  gap:.21em;
  cursor:default;
  opacity:1;
}
.typing i { width:.32em; height:.32em; border-radius:100%; background:currentColor; opacity:.65; }
.motion .typing i { animation: reply .7s ease-in-out infinite; }
.motion .typing i:nth-child(2) { animation-delay:.11s; }
.motion .typing i:nth-child(3) { animation-delay:.22s; }
.motion.paused .typing i { animation-play-state:paused; }
@keyframes reply {
  0%,60%,100% { transform: translateY(0); opacity:.48; }
  30% { transform: translateY(-.17em); opacity:1; }
}
.track { pointer-events:none; }
.art {
  position:absolute;
  left: var(--edge);
  bottom: calc(var(--foot) - var(--thumb) / 2);
  width:var(--thumb);
  aspect-ratio:1;
  border-radius:15%;
  display:grid;
  place-items:center;
  background:#ffffff19;
  box-shadow:0 6px 28px #06121840;
  overflow:hidden;
}
.art img { position:absolute; width:100%; height:100%; object-fit:cover; }
.art svg { width:46%; height:46%; color:#ffffffbc; }
.caption {
  position:absolute;
  bottom:var(--foot);
  left:calc(var(--edge) + var(--thumb) + 1.2vw);
  transform:translateY(50%);
  display:grid;
  width:max-content;
  max-width:calc(29vw - var(--thumb));
  font-size:clamp(15px,1.55vw,28px);
  line-height:1.34;
  text-shadow:0 1px 9px #08162445;
}
.caption strong,.caption span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.caption strong { font-weight:600; }
.caption span { font-size:.78em; opacity:.8; margin-top:.22em; }
.intro .art {
  left:calc(50% - var(--cover) / 2);
  bottom:calc(56% - var(--cover) / 2);
  width:var(--cover);
  border-radius:6%;
}
.intro .caption {
  bottom:calc(56% - var(--cover) / 2 - 2.8vh);
  left:50%;
  max-width:70%;
  text-align:center;
  transform:translate(-50%,100%);
  font-size:clamp(20px, min(2.4vw,3.7vh),42px);
}
.motion .art,.motion .caption {
  transition: left .66s, bottom .66s, width .66s, max-width .66s, border-radius .66s, transform .66s, font-size .66s;
  transition-timing-function:cubic-bezier(.22,.78,.2,1);
}
</style>
