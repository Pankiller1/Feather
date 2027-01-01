<script setup lang="ts">
import { Icon } from '@iconify/vue';
import iconRotateClockwise from '@iconify/icons-tabler/rotate-clockwise';
import iconX from '@iconify/icons-tabler/x';
import {
  useSettingsStore,
  KTV_COLORS,
  type KtvHighlight,
  type KtvSignStyle,
  type LyricAlignMode,
  type LyricFontFamily,
  type LyricFontSize,
  type LyricHighlightColor,
  type LyricLineSpacing,
  type PoemStyle,
  type RainIntensity,
  type RainLyricStyle,
} from '@/stores/settings';
import { echoSystem } from '@/native/echoSystem';
import { useI18n, type I18nKey } from '@/i18n';

const props = withDefaults(
  defineProps<{
    open: boolean;
    poem?: boolean;
    ktv?: boolean;
    rain?: boolean;
    dialogue?: boolean;
    /** 'stage' = dark translucent Apple Music glass popover; 'sheet' = mobile sheet overlay */
    variant?: 'stage' | 'mobile';
  }>(),
  {
    variant: 'stage',
    poem: false,
  },
);

const emit = defineEmits<{
  close: [];
}>();

const settings = useSettingsStore();
const { t, effectiveLocale } = useI18n();

const poemOptions: Array<{ id: PoemStyle; label: I18nKey }> = [
  { id: 'quill', label: 'desktop.stage.poemQuill' },
  { id: 'classic', label: 'desktop.stage.poemClassic' },
];

const rainOptions: Array<{ id: RainIntensity; label: I18nKey }> = [
  { id: 'light', label: 'desktop.stage.rainLight' },
  { id: 'steady', label: 'desktop.stage.rainSteady' },
  { id: 'heavy', label: 'desktop.stage.rainHeavy' },
];

const rainStyleOptions: Array<{ id: RainLyricStyle; label: I18nKey }> = [
  { id: 'scatter', label: 'desktop.stage.rainStyleScatter' },
  { id: 'line', label: 'desktop.stage.rainStyleLine' },
];

const sizeOptions: Array<{ id: LyricFontSize; label: I18nKey }> = [
  { id: 'standard', label: 'settings.lyricSize.standard' },
  { id: 'large', label: 'settings.lyricSize.large' },
  { id: 'xlarge', label: 'lyrics.extraLarge' },
];

const fontOptions: Array<{ id: LyricFontFamily; label: I18nKey }> = [
  { id: 'system', label: 'lyrics.system' },
  { id: 'pingfang', label: 'lyrics.pingfang' },
  { id: 'source-han', label: 'lyrics.sourceHan' },
  { id: 'lxgw', label: 'lyrics.lxgw' },
];

const colorOptions: Array<{ id: LyricHighlightColor; label: I18nKey; swatch: string }> = [
  { id: 'white', label: 'settings.desktopLyricsColorWhite', swatch: '#ffffff' },
  { id: 'accent', label: 'lyrics.accent', swatch: 'linear-gradient(135deg, #6b96ff, #ff375f)' },
  { id: 'gold', label: 'settings.desktopLyricsColorGold', swatch: '#ffd60a' },
  { id: 'cyan', label: 'lyrics.cyan', swatch: '#64d2ff' },
];

const signOptions: Array<{ id: KtvSignStyle; label: I18nKey }> = [
  { id: 'retro', label: 'desktop.stage.ktvSignRetro' },
  { id: 'script', label: 'desktop.stage.ktvSignScript' },
];

const ktvOptions: Array<{ id: KtvHighlight; label: I18nKey }> = [
  { id: 'blue', label: 'desktop.stage.ktvBlue' },
  { id: 'gold', label: 'desktop.stage.ktvGold' },
  { id: 'pink', label: 'desktop.stage.ktvPink' },
];

const spacingOptions: Array<{ id: LyricLineSpacing; label: I18nKey }> = [
  { id: 'compact', label: 'lyrics.tight' },
  { id: 'normal', label: 'lyrics.normal' },
  { id: 'relaxed', label: 'lyrics.wide' },
];

const alignOptions: Array<{ id: LyricAlignMode; label: I18nKey }> = [
  { id: 'auto', label: 'lyrics.default' },
  { id: 'center', label: 'lyrics.center' },
  { id: 'left', label: 'lyrics.left' },
];

function pick<T>(setter: (v: T) => void, val: T) {
  echoSystem.haptic('selection');
  setter(val);
}

function resetAppearance() {
  echoSystem.haptic('light');
  settings.lyricFontSize = 'standard';
  if (props.rain) {
    settings.rainIntensity = 'steady';
    settings.rainLyricStyle = 'scatter';
    return;
  }
  // Quill owns its typeface. Switching styles must preserve the shared font.
  if (props.poem) settings.poemStyle = 'quill';
  else settings.lyricFontFamily = 'system';
  if (props.dialogue) return;
  if (props.ktv) {
    settings.ktvHighlight = 'blue';
    settings.ktvSignStyle = 'retro';
    return;
  }
  settings.lyricHighlightColor = 'white';
  settings.lyricLineSpacing = 'normal';
  settings.lyricAlign = 'auto';
}
</script>

<template>
  <Transition name="dt-popover">
    <div
      v-if="props.open"
      class="lyric-appearance-popover rounded-[22px] p-3.5 text-white select-none shadow-2xl border border-white/18 backdrop-blur-2xl"
      :class="
        props.variant === 'mobile'
          ? 'w-[min(88vw,320px)] bg-[#141724]/88'
          : 'w-[308px] bg-[#121623]/84'
      "
      data-lyric-appearance-popover
      :data-poem-appearance="props.poem ? settings.poemStyle : undefined"
      :data-ktv-appearance="props.ktv ? settings.ktvHighlight : undefined"
      :data-rain-appearance="props.rain ? settings.rainIntensity : undefined"
      :data-rain-lyric-style="props.rain ? settings.rainLyricStyle : undefined"
      @click.stop
      @mousedown.stop
      @touchstart.stop
    >
      <div class="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/12">
        <div class="flex items-center gap-2">
          <span class="px-2 py-0.5 rounded-full bg-white/14 text-[11px] font-bold tracking-wide">Aa</span>
          <span class="text-[13px] font-bold tracking-tight">{{ t('lyrics.appearance') }}</span>
        </div>
        <div class="flex items-center gap-1">
          <button
            type="button"
            class="h-6.5 px-2 rounded-full border-0 bg-white/10 hover:bg-white/18 text-white/80 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer am-tap"
            data-lyric-appearance-reset
            @click="resetAppearance"
          >
            <Icon :icon="iconRotateClockwise" class="w-3 h-3" />
            <span>{{ t('lyrics.default') }}</span>
          </button>
          <button
            type="button"
            class="w-6.5 h-6.5 rounded-full border-0 bg-white/10 hover:bg-white/18 text-white/80 flex items-center justify-center cursor-pointer am-tap"
            :aria-label="t('lyrics.closeAppearance')"
            @click="emit('close')"
          >
            <Icon :icon="iconX" class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div class="space-y-3">
        <div v-if="props.rain" class="space-y-1.5" role="group" :aria-label="t('desktop.stage.rainLyricStyle')">
          <div class="text-[11px] font-semibold text-white/70">{{ t('desktop.stage.rainLyricStyle') }}</div>
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="opt in rainStyleOptions"
              :key="opt.id"
              type="button"
              class="h-8 rounded-xl border text-xs font-semibold cursor-pointer transition-colors am-tap"
              :class="settings.rainLyricStyle === opt.id
                ? 'border-white/35 bg-white text-[#10131e]'
                : 'border-white/10 bg-white/8 text-white/82 hover:bg-white/14'"
              :aria-pressed="settings.rainLyricStyle === opt.id"
              :data-rain-lyric-style-opt="opt.id"
              @click="pick((v) => (settings.rainLyricStyle = v), opt.id)"
            >{{ t(opt.label) }}</button>
          </div>
        </div>
        <div v-if="props.rain" class="space-y-1.5" role="group" :aria-label="t('desktop.stage.rainIntensity')">
          <div class="text-[11px] font-semibold text-white/70">{{ t('desktop.stage.rainIntensity') }}</div>
          <div class="grid grid-cols-3 gap-1.5">
            <button
              v-for="opt in rainOptions"
              :key="opt.id"
              type="button"
              class="h-8 rounded-xl border text-xs font-semibold cursor-pointer transition-colors am-tap"
              :class="settings.rainIntensity === opt.id
                ? 'border-white/35 bg-white text-[#10131e]'
                : 'border-white/10 bg-white/8 text-white/82 hover:bg-white/14'"
              :aria-pressed="settings.rainIntensity === opt.id"
              :data-rain-intensity="opt.id"
              @click="pick((v) => (settings.rainIntensity = v), opt.id)"
            >{{ t(opt.label) }}</button>
          </div>
        </div>
        <div v-if="props.ktv" class="space-y-1.5" role="group" :aria-label="t('desktop.stage.ktvSignStyle')">
          <div class="text-[11px] font-semibold text-white/70">{{ t('desktop.stage.ktvSignStyle') }}</div>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="opt in signOptions"
              :key="opt.id"
              type="button"
              class="flex flex-col items-center gap-1 py-2 rounded-xl border cursor-pointer transition-colors text-xs font-semibold"
              :class="settings.ktvSignStyle === opt.id
                ? 'border-white/75 bg-white/12 text-white'
                : 'border-white/12 bg-black/25 text-white/70 hover:bg-white/8'"
              :aria-pressed="settings.ktvSignStyle === opt.id"
              :data-ktv-sign-option="opt.id"
              @click="pick((v) => (settings.ktvSignStyle = v), opt.id)"
            >
              <slot name="sign-preview" :variant="opt.id" />
              {{ t(opt.label) }}
            </button>
          </div>
        </div>
        <div
          v-if="props.poem"
          class="space-y-1.5"
          role="group"
          :aria-label="t('desktop.stage.modeCentered')"
        >
          <div class="text-[11px] font-semibold text-white/62">{{ t('desktop.stage.modeCentered') }}</div>
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="opt in poemOptions"
              :key="opt.id"
              type="button"
              class="min-h-8 px-1.5 rounded-xl border text-[12px] font-semibold cursor-pointer transition-colors am-tap"
              :class="
                settings.poemStyle === opt.id
                  ? 'border-white/35 bg-white text-[#10131e]'
                  : 'border-white/10 bg-white/8 text-white/82 hover:bg-white/14'
              "
              :aria-pressed="settings.poemStyle === opt.id"
              :data-poem-style-opt="opt.id"
              @click="pick((v) => (settings.poemStyle = v), opt.id)"
            >
              {{ t(opt.label) }}
            </button>
          </div>
          <p v-if="settings.poemStyle === 'quill'" class="mb-0 text-[11.5px] leading-relaxed text-white/75">
            {{ t('desktop.stage.poemQuillHint') }}
          </p>
        </div>

        <!-- Font Size -->
        <div class="space-y-1.5">
          <div class="text-[11px] font-semibold text-white/62">{{ t('lyrics.size') }}</div>
          <div class="grid grid-cols-3 gap-1.5">
            <button
              v-for="opt in sizeOptions"
              :key="opt.id"
              type="button"
              class="h-7.5 rounded-xl border text-[12px] font-semibold cursor-pointer transition-colors am-tap"
              :class="
                settings.lyricFontSize === opt.id
                  ? 'border-white/35 bg-white text-[#10131e]'
                  : 'border-white/10 bg-white/8 text-white/82 hover:bg-white/14'
              "
              :data-lyric-size-opt="opt.id"
              @click="pick((v) => (settings.lyricFontSize = v), opt.id)"
            >
              {{ t(opt.label) }}
            </button>
          </div>
        </div>

        <!-- Font Family -->
        <div v-if="!props.rain && (!props.poem || settings.poemStyle === 'classic')" class="space-y-1.5">
          <div class="text-[11px] font-semibold text-white/62">{{ t('lyrics.font') }}</div>
          <div class="grid grid-cols-4 gap-1.5">
            <button
              v-for="opt in fontOptions"
              :key="opt.id"
              type="button"
              class="h-7.5 rounded-xl border text-[11.5px] font-semibold cursor-pointer transition-colors am-tap truncate px-1"
              :class="
                settings.lyricFontFamily === opt.id
                  ? 'border-white/35 bg-white text-[#10131e]'
                  : 'border-white/10 bg-white/8 text-white/82 hover:bg-white/14'
              "
              :data-lyric-font-opt="opt.id"
              :title="t(opt.label)"
              @click="pick((v) => (settings.lyricFontFamily = v), opt.id)"
            >
              {{ t(opt.label) }}
            </button>
          </div>
        </div>

        <!-- Highlight Color -->
        <div v-if="props.ktv" class="space-y-1.5">
          <div class="text-[11px] font-semibold text-white/70">{{ t('desktop.stage.ktvHighlight') }}</div>
          <div class="grid grid-cols-3 gap-1.5">
            <button
              v-for="opt in ktvOptions"
              :key="opt.id"
              type="button"
              class="h-8 rounded-xl border text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5"
              :class="settings.ktvHighlight === opt.id ? 'border-white/40 bg-white/22' : 'border-white/10 bg-white/8 hover:bg-white/14'"
              :aria-pressed="settings.ktvHighlight === opt.id"
              @click="pick((v) => (settings.ktvHighlight = v), opt.id)"
            >
              <span class="w-2.5 h-2.5 rounded-full ring-1 ring-white/70" :style="{ background: KTV_COLORS[opt.id] }" />
              {{ t(opt.label) }}
            </button>
          </div>
        </div>
        <div v-else-if="!props.rain && !props.dialogue" class="space-y-1.5">
          <div class="text-[11px] font-semibold text-white/62">{{ t('lyrics.highlight') }}</div>
          <div class="grid grid-cols-4 gap-1.5">
            <button
              v-for="opt in colorOptions"
              :key="opt.id"
              type="button"
              class="h-7.5 rounded-xl border text-[11.5px] font-semibold cursor-pointer transition-colors am-tap inline-flex items-center justify-center gap-1.5 px-1"
              :class="
                settings.lyricHighlightColor === opt.id
                  ? 'border-white/40 bg-white/22 text-white shadow-xs'
                  : 'border-white/10 bg-white/8 text-white/78 hover:bg-white/14'
              "
              :data-lyric-color-opt="opt.id"
              @click="pick((v) => (settings.lyricHighlightColor = v), opt.id)"
            >
              <span
                class="w-2.5 h-2.5 rounded-full shrink-0 border border-black/20"
                :style="{ background: opt.swatch }"
              />
              <span class="truncate">{{ t(opt.label) }}</span>
            </button>
          </div>
        </div>

        <!-- Line Spacing & Alignment -->
        <div v-if="!props.ktv && !props.rain && !props.dialogue" class="grid gap-2.5" :class="effectiveLocale === 'en' ? 'grid-cols-1' : 'grid-cols-2'">
          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold text-white/62">{{ t('lyrics.spacing') }}</div>
            <div class="grid grid-cols-3 gap-1">
              <button
                v-for="opt in spacingOptions"
                :key="opt.id"
                type="button"
                class="h-7 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors am-tap"
                :class="
                  settings.lyricLineSpacing === opt.id
                    ? 'border-white/35 bg-white text-[#10131e]'
                    : 'border-white/10 bg-white/8 text-white/80 hover:bg-white/14'
                "
                :data-lyric-spacing-opt="opt.id"
                @click="pick((v) => (settings.lyricLineSpacing = v), opt.id)"
              >
                {{ t(opt.label) }}
              </button>
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold text-white/62">{{ t('lyrics.alignment') }}</div>
            <div class="grid grid-cols-3 gap-1">
              <button
                v-for="opt in alignOptions"
                :key="opt.id"
                type="button"
                class="h-7 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors am-tap"
                :class="
                  settings.lyricAlign === opt.id
                    ? 'border-white/35 bg-white text-[#10131e]'
                    : 'border-white/10 bg-white/8 text-white/80 hover:bg-white/14'
                "
                :data-lyric-align-opt="opt.id"
                @click="pick((v) => (settings.lyricAlign = v), opt.id)"
              >
                {{ t(opt.label) }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
[data-poem-appearance], [data-ktv-appearance], [data-rain-appearance] {
  background-color: rgb(18 22 35 / 96%);
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 84px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* The central sign spans at most 36% of the window. Keep both styles visible while choosing. */
[data-ktv-appearance] {
  max-width: min(100vw - 24px, max(260px, 32vw - 32px));
}

@container stage-hud (max-width: 560px) {
  [data-poem-appearance], [data-ktv-appearance], [data-rain-appearance] {
    position: fixed;
    top: 60px;
    right: 12px;
  }
}
</style>
