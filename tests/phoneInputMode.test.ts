import { effectScope } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { phoneKeyboardActive, usePhoneInputMode } from '@/phone/inputMode';
import { transformCssForLegacyWebView } from '../scripts/legacyWebViewCssPlugin';

describe('phone interaction feedback', () => {
  it('only enables focus cues for keyboard navigation and resets on the next touch', () => {
    const classes = new Set<string>();
    const doc = Object.assign(new EventTarget(), { documentElement: { classList: {
      add: (name: string) => classes.add(name),
      remove: (...names: string[]) => names.forEach(name => classes.delete(name)),
      contains: (name: string) => classes.has(name),
    } } });
    const key = (key: string, isComposing = false) =>
      doc.dispatchEvent(Object.assign(new Event('keydown'), { key, isComposing }));
    const scope = effectScope();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('HTMLElement', class {});
    try {
      scope.run(usePhoneInputMode);
      expect(classes.has('phone-ui')).toBe(true);
      key('AudioVolumeUp');
      key('GoBack');
      key('Enter', true);
      expect(phoneKeyboardActive()).toBe(false);
      for (const name of ['Tab', 'ArrowDown', 'Enter']) {
        key(name);
        expect(phoneKeyboardActive()).toBe(true);
        doc.dispatchEvent(new Event('pointerdown'));
        expect(phoneKeyboardActive()).toBe(false);
      }
      scope.stop();
      key('Tab');
      expect(classes.size).toBe(0);
    } finally {
      scope.stop();
      vi.unstubAllGlobals();
    }
  });

  it('keeps phone control styles free of sticky hover and focus after WebView conversion', () => {
    const files = import.meta.glob<string>('../src/phone/*.{vue,css}', { query: '?raw', import: 'default', eager: true });
    const unsafe: string[] = [];
    for (const [file, source] of Object.entries(files)) {
      const css = file.endsWith('.css') ? source
        : [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');
      const converted = transformCssForLegacyWebView(css);
      for (const [, selector] of converted.matchAll(/([^{}]+)\{/g)) {
        if (/:(?:focus|hover)\b/.test(selector) && !selector.includes('.phone-keyboard') &&
            !selector.includes('input:focus')) unsafe.push(file + ' ' + selector.trim());
      }
    }
    expect(Object.keys(files)).toContain('../src/phone/PhoneChoice.vue');
    expect(unsafe).toEqual([]);
  });
});
