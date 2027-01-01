import { readFileSync } from 'node:fs';
import { createPinia } from 'pinia';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import { describe, expect, it } from 'vitest';
import { buildSettingIndex, findSettingTargets } from '@/desktop/desktopSettingSearch';
import DesktopSettingsView from '@/desktop/views/DesktopSettingsView.vue';
import { useSettingsStore } from '@/stores/settings';

const context = {
  locale: 'zh-CN' as const, mac: true,
  options: { outputDevice: ['Studio Display'], fontFamily: ['霞鹜文楷'], sidebar: ['智能歌单'] },
  shortcuts: [{ id: 'focusSearch', label: '聚焦搜索', combo: 'Mod+K', displayKey: '⌘ K' }],
};
const index = buildSettingIndex(context);
const first = (q: string) => findSettingTargets(index, q)[0]?.id;

describe('Desktop setting search', () => {
  it('resolves setting names, aliases, choices, shortcuts and hardware to individual rows', () => {
    expect(first('iPod 置顶')).toBe('ipodAlwaysOnTop');
    expect(first('歌曲列表密度')).toBe('density');
    expect(first('白底红')).toBe('appIcon');
    expect(first('黑黄')).toBe('appIcon');
    expect(first('白红')).toBe('appIcon');
    expect(first('App Icon')).toBe('appIcon');
    expect(first('智能歌单')).toBe('sidebar');
    expect(first('小羽')).toBe('xiaoyu');
    expect(first('桌寵')).toBe('xiaoyu');
    expect(first('desktop pet')).toBe('xiaoyu');
    expect(first('音你而在')).toBe('stageLayout');
    expect(first('一眼万年')).toBe('stageLayout');
    expect(first('黑色幽默')).toBe('stageLayout');
    expect(first('独家记忆')).toBe('stageLayout');
    expect(first('沉浸舞台 排序')).toBe('stageLayout');
    expect(first('Endless Rain')).toBe('stageLayout');
    expect(first('无缝衔接')).toBe('transitionMode');
    expect(first('LUFS')).toBe('lufs');
    expect(first('输出设备')).toBe('outputDevice');
    expect(first('Audio Output')).toBe('outputDevice');
    expect(first('Studio display')).toBe('outputDevice');
    expect(first('  ＤＡＣ ')).toBe('outputDevice');
    expect(first('⌘ K')).toBe('shortcut-focusSearch');
    expect(first('霞鹜文楷')).toBe('fontFamily');
    expect(first('罗马音')).toBe('romanization');
    expect(first('音频引擎')).toBe('catEngine');
    expect(first('检查更新')).toBe('catAbout');
    expect(first('GitHub')).toBe('catAbout');
    expect(first('複製版本資訊')).toBe('catAbout');
    expect(first('  ')).toBeUndefined();
  });

  it('uses localized labels and excludes macOS-only settings on other platforms', () => {
    const english = buildSettingIndex({ ...context, locale: 'en', mac: false });
    expect(findSettingTargets(english, '歌曲列表密度')[0].label).toBe('Song list density');
    expect(english.some((item) => ['menubar', 'immersiveKeepAwake'].includes(item.id))).toBe(false);
    expect(first('菜单栏')).toBe('menubar');
  });

  it('opens the pet and stage editor together between Lyrics and AI services', async () => {
    const pinia = createPinia();
    useSettingsStore(pinia).locale = 'zh-CN';
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/desktop/settings', component: DesktopSettingsView }],
    });
    const render = async (cat: string) => {
      await router.push({ path: '/desktop/settings', query: { cat } });
      return renderToString(createSSRApp(DesktopSettingsView).use(pinia).use(router));
    };
    const appearance = await render('appearance');
    expect(appearance).not.toContain('data-xiaoyu-preview');
    expect(appearance).not.toContain('data-stage-layout');
    const html = await render('personalization');
    const categories = [...html.matchAll(/data-settings-cat="([^"]+)"/g)].map(match => match[1]);
    const lyrics = categories.indexOf('lyrics');
    expect(categories.slice(lyrics, lyrics + 3)).toEqual(['lyrics', 'personalization', 'ai']);
    expect(html).toContain('aria-label="个性化"');
    expect(html).toContain('data-xiaoyu-preview');
    expect(html).toContain('data-stage-layout');
    for (const term of ['小羽', '自定义舞台', 'Endless Rain']) {
      expect(findSettingTargets(index, term)[0].category).toBe('personalization');
    }
  });

  it('keeps every indexed row reachable within its own preferences section', () => {
    const view = readFileSync(new URL('../src/desktop/views/DesktopSettingsView.vue', import.meta.url), 'utf8');
    for (const target of index) {
      const section = view.split(`<section v-if="shows('${target.category}')"`)[1].split('</section>')[0];
      const selector = target.id === 'sidebar' ? 'data-settings-sidebar-customizer' :
        target.id.startsWith('shortcut-') ? ':data-setting="\'shortcut-\' + sc.id"' : `data-setting="${target.id}"`;
      expect(section, target.id).toContain(selector);
    }
  });
});
