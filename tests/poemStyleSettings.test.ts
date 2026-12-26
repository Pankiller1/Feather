import { createPinia } from 'pinia';
import { createSSRApp, nextTick } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LyricAppearancePopover from '@/components/LyricAppearancePopover.vue';
import { echoSystem } from '@/native/echoSystem';
import { exportLocalBackupJson, restoreLocalBackupJson } from '@/services/backup/backupService';
import { useSettingsStore, type AppLocale, type PoemStyle } from '@/stores/settings';

afterEach(() => vi.restoreAllMocks());

async function renderPopover(locale: AppLocale, style: PoemStyle, poem?: boolean) {
  const pinia = createPinia();
  const settings = useSettingsStore(pinia);
  settings.locale = locale;
  settings.lyricFontFamily = 'pingfang';
  settings.poemStyle = style;
  const html = await renderToString(createSSRApp(LyricAppearancePopover, { open: true, poem }).use(pinia));
  expect(settings.lyricFontFamily).toBe('pingfang');
  return html;
}

describe('Soft Glow appearance preferences', () => {
  it('defaults missing and invalid styles to Quill while preserving older settings', async () => {
    const get = vi.spyOn(echoSystem, 'kvGetJson').mockResolvedValue({ lyricFontFamily: 'lxgw' });
    vi.spyOn(echoSystem, 'kvSetJson').mockResolvedValue(undefined);
    const settings = useSettingsStore(createPinia());
    expect(settings.poemStyle).toBe('quill');
    await settings.hydrate();
    expect(settings.poemStyle).toBe('quill');
    expect(settings.lyricFontFamily).toBe('lxgw');
    get.mockResolvedValue({ poemStyle: 'futureStyle' });
    settings.poemStyle = 'classic';
    await settings.hydrate();
    expect(settings.poemStyle).toBe('quill');
    await settings.importSnapshot({ poemStyle: 'classic' });
    await settings.importSnapshot({ lyricFontSize: 'large' });
    expect(settings.poemStyle).toBe('classic');
    await settings.importSnapshot({ poemStyle: 'unexpected' as PoemStyle });
    expect(settings.poemStyle).toBe('quill');
  });

  it('persists the style on change and round-trips both style and shared font through a backup', async () => {
    const saved = new Map<string, unknown>();
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (key, fallback) => saved.get(key) ?? fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (key, value) => { saved.set(key, value); });
    const settings = useSettingsStore(createPinia());
    await settings.hydrate();
    settings.lyricFontFamily = 'source-han';
    await nextTick();
    settings.poemStyle = 'classic';
    await nextTick();
    expect(saved.get('settings.v1')).toMatchObject({ poemStyle: 'classic', lyricFontFamily: 'source-han' });
    const restored = useSettingsStore(createPinia());
    await restored.hydrate();
    expect(restored.poemStyle).toBe('classic');
    const json = await exportLocalBackupJson({}, restored.exportSnapshot());
    restored.poemStyle = 'quill';
    restored.lyricFontFamily = 'system';
    await restoreLocalBackupJson(json, { applyStats: async () => {}, applySettings: restored.importSnapshot });
    expect(restored.poemStyle).toBe('classic');
    expect(restored.lyricFontFamily).toBe('source-han');
  });

  it('only shows the switch in Soft Glow and keeps global font selection available in Classic', async () => {
    const normal = await renderPopover('zh-CN', 'quill');
    expect(normal).not.toContain('data-poem-style-opt');
    expect(normal).toContain('data-lyric-font-opt="pingfang"');
    const classic = await renderPopover('zh-CN', 'classic', true);
    expect(classic).toContain('data-poem-appearance="classic"');
    expect(classic).toContain('经典柔光');
    expect(classic).toContain('data-lyric-font-opt="pingfang"');
    expect(classic).not.toContain('笔尖');
  });

  it.each([
    ['zh-CN', '羽墨诗篇', '经典柔光', '笔尖随逐字歌词移动', '减少动态效果'],
    ['zh-TW', '羽墨詩篇', '經典柔光', '筆尖隨逐字歌詞移動', '減少動態效果'],
    ['en', 'Quill &amp; Ink', 'Classic Glow', 'quill follows each word', 'Reduce Motion'],
  ] as const)('uses localized style names and explains reduced motion for %s', async (locale, quill, classic, timing, motion) => {
    const html = await renderPopover(locale, 'quill', true);
    expect(html).toContain(quill);
    expect(html).toContain(classic);
    expect(html).toContain(timing);
    expect(html).toContain(motion);
    expect(html).toContain('data-poem-appearance="quill"');
    expect(html).not.toContain('data-lyric-font-opt');
    expect(html).toContain('data-lyric-size-opt');
  });
});
