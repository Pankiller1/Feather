import { createPinia } from 'pinia';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DesktopImmersiveStage from '@/desktop/DesktopImmersiveStage.vue';
import { useDesktopStore } from '@/desktop/desktopState';
import { usePlayerStore } from '@/stores/player';

describe('Immersive playback bar artwork', () => {
  afterEach(() => { vi.useRealTimers(); });

  async function renderBar(mode: 'solo' | 'theater' | 'ktv' | 'rain', coverUrl: string) {
    vi.useFakeTimers();
    const pinia = createPinia();
    const app = createSSRApp(DesktopImmersiveStage).use(pinia);
    useDesktopStore(pinia).openImmersive(mode);
    const player = usePlayerStore(pinia);
    player.queue = [{ id: '1', hash: '1', title: '晚潮', artist: '南枝', album: '', duration: 180, coverUrl }];
    player.currentIndex = 0;
    const html = await renderToString(app);
    return html.split('data-stage-solo-meta')[1]?.split('data-stage-solo-prev')[0] ?? '';
  }

  it.each(['solo', 'theater', 'ktv', 'rain'] as const)('shows the current cover before the %s track title', async mode => {
    const bar = await renderBar(mode, '/cover.jpg');
    expect(bar).toContain('data-stage-track-cover');
    expect(bar).toMatch(/<img[^>]*src="\/cover.jpg"[^>]*>[\s\S]*晚潮[\s\S]*南枝/);
  });

  it('keeps the artwork slot and title without an empty image when the track has no cover', async () => {
    const bar = await renderBar('solo', '');
    expect(bar).toContain('data-stage-track-cover');
    expect(bar).not.toContain('<img');
    expect(bar).toContain('晚潮');
  });
});
