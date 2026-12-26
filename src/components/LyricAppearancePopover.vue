<script setup lang="ts">
import { Icon } from '@iconify/vue';
import iconRotateClockwise from '@iconify/icons-tabler/rotate-clockwise';
import iconX from '@iconify/icons-tabler/x';
import {
  useSettingsStore,
  type LyricAlignMode,
  type LyricFontFamily,
  type LyricFontSize,
  type LyricHighlightColor,
  type LyricLineSpacing,
  type PoemStyle,
} from '@/stores/settings';
import { echoSystem } from '@/native/echoSystem';
import { useI18n, type I18nKey } from '@/i18n';

const props = withDefaults(
  defineProps<{
    open: boolean;
    poem?: boolean;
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
  // Quill owns its typeface. Switching styles must preserve the shared font.
  if (props.poem) settings.poemStyle = 'quill';
  else settings.lyricFontFamily = 'system';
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
        <div v-if="!props.poem || settings.poemStyle === 'classic'" class="space-y-1.5">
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
        <div class="space-y-1.5">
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
        <div class="grid gap-2.5" :class="effectiveLocale === 'en' ? 'grid-cols-1' : 'grid-cols-2'">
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
[data-poem-appearance] {
  background-color: rgb(18 22 35 / 96%);
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 84px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

@container stage-hud (max-width: 560px) {
  [data-poem-appearance] {
    position: fixed;
    top: 60px;
    right: 12px;
  }
}
</style>
