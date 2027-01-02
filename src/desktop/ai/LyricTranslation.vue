<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import { useDesktopText } from '../desktopText';
import { aiError } from './client';
import { useIntelligence } from './service';
import { translationKey, translationRows } from './translation';

defineEmits<{ close: [] }>();
const player = usePlayerStore();
const settings = useSettingsStore();
const ai = useIntelligence();
const tr = useDesktopText();
const { effectiveLocale } = useI18n();
const key = computed(() => player.currentSong ? translationKey(player.currentSong, effectiveLocale.value, player.lyrics) : '');
const saved = computed(() => ai.archive.translations[key.value]);
const rows = computed(() => translationRows(player.lyrics, effectiveLocale.value));
const error = ref('');
const host = computed(() => new URL(ai.settings.base).hostname);
const title = computed(() => tr('AI 歌词翻译', 'AI 歌詞翻譯', 'AI lyric translation'));

async function run(remove: boolean) {
  error.value = '';
  const id = key.value;
  try {
    if (remove) await ai.removeTranslation(id);
    else if (await ai.translateLyrics(id, effectiveLocale.value, rows.value) && key.value === id) {
      settings.showTranslation = true;
    }
  } catch (e) {
    if (key.value === id) error.value = aiError(e, tr);
  }
}
</script>

<template>
  <section class="translation" role="dialog" :aria-label="title" @mousedown.stop @click.stop @keydown.enter.stop @keydown.space.stop>
    <header>
      <strong>{{ title }}</strong>
      <button type="button" :aria-label="tr('关闭','關閉','Close')" @click="$emit('close')">×</button>
    </header>
    <p v-if="player.lyricsLoading">{{ tr('正在加载歌词…','正在載入歌詞…','Loading lyrics…') }}</p>
    <p v-else-if="!player.lyrics.lines.length">{{ tr('本曲暂无歌词','本曲暫無歌詞','No lyrics available.') }}</p>
    <p v-else-if="ai.busy.translation" role="status">{{ tr('正在翻译歌词…','正在翻譯歌詞…','Translating lyrics…') }}</p>
    <p v-else-if="rows.length">
      {{ tr(`将 ${rows.length} 行缺译歌词发送至 ${host}，翻译为简体中文。`,
        `將 ${rows.length} 行缺譯歌詞傳送至 ${host}，翻譯為繁體中文。`,
        `Send ${rows.length} untranslated lines to ${host} for English translation.`) }}
      {{ tr('可能产生费用。译文保存在本机，保留已有翻译。','可能產生費用。譯文儲存在本機，保留已有翻譯。','Charges may apply. Results stay on this device alongside existing translations.') }}
    </p>
    <p v-else-if="saved" role="status">{{ tr('已保存 AI 译文，可随时移除。','已儲存 AI 譯文，可隨時移除。','AI translation saved on this device.') }}</p>
    <p v-else>{{ tr('没有需要补译的歌词','沒有需要補譯的歌詞','No missing translations.') }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <footer v-if="!player.lyricsLoading && !ai.busy.translation">
      <button v-if="saved" type="button" @click="run(true)">{{ tr('移除 AI 译文','移除 AI 譯文','Remove AI translation') }}</button>
      <button v-if="saved && !settings.showTranslation" type="button" @click="settings.showTranslation = true">{{ tr('显示翻译','顯示翻譯','Show translations') }}</button>
      <button v-if="rows.length" type="button" class="primary" @click="run(false)">{{ tr('确认翻译','確認翻譯','Translate') }}</button>
    </footer>
  </section>
</template>

<style scoped>
.translation { position: absolute; right: 24px; top: 58px; z-index: 70; width: min(320px, 90vw); padding: 16px; border-radius: 18px; border: 1px solid #ffffff26; background: #12131ded; color: white; backdrop-filter: blur(24px); box-shadow: 0 16px 50px #0005; font-size: 13px; text-align: left; white-space: normal; }
header, footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
p { margin: 12px 0; line-height: 1.6; opacity: .8; overflow-wrap: anywhere; }
button { cursor: pointer; padding: 6px 10px; border-radius: 16px; background: #ffffff1a; color: inherit; }
header button { font-size: 18px; line-height: 1; padding: 4px 8px; }
.primary { margin-left: auto; color: #171824; background: white; }
[role="alert"] { color: #ffb5b5; }
</style>
