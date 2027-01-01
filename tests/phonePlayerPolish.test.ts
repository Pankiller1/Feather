import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia } from 'pinia';
import { playerGesture } from '@/phone/playerGesture';
import { artworkSources, songArtwork } from '@/phone/songArtwork';
import { kugouApi } from '@/services/kugou/kugouEngine';
import { usePlayerStore } from '@/stores/player';
import type { ArtistDetail, Song } from '@/types/music';

const fixture = (id: string): Song => ({
  id, title:id, artist:'One / Two', album:'Album', albumId:'99', hash:'', duration:180,
  coverUrl:'track.jpg', artists:[{ id:'1', name:'One' }, { id:'2', name:'Two' }],
});
afterEach(() => { vi.restoreAllMocks(); });

describe('Android dock and cover gestures', () => {
  it('distinguishes a tap, vertical flick, horizontal skips and short pulls', () => {
    function swipe(x: number, y: number, ms: number) {
      const gesture = playerGesture({clientX:100, clientY:300, timeStamp:0}, true, 0);
      gesture.update({clientX:100+x, clientY:300+y, timeStamp:ms});
      return gesture.miniAction();
    }
    expect(swipe(1, 2, 50)).toBe('tap');
    expect(swipe(2, -28, 45)).toBe('expand');
    expect(swipe(2, -28, 320)).toBe('restore');
    expect(swipe(2, -62, 320)).toBe('expand');
    expect(swipe(2, 92, 50)).toBe('restore');
    expect(swipe(-110, -9, 330)).toBe('next');
    expect(swipe(43, -2, 40)).toBe('previous');
  });

  it('previews manual skips in repeat-one and wraparound without changing the automatic next song', () => {
    const player = usePlayerStore(createPinia());
    player.queue = ['A','B','C'].map(fixture);
    player.currentIndex = 2;
    player.playMode = 'repeat-one';
    expect(player.manualNeighbors.previous?.id).toBe('B');
    expect(player.manualNeighbors.next?.id).toBe('A');
    expect(player.upcomingNextSong?.id).toBe('C');
    player.queue = [fixture('A')];
    player.currentIndex = 0;
    expect(player.manualNeighbors).toEqual({ previous:null, next:null });
  });
});

describe('Song artwork', () => {
  it('prefers a large image, retains the original resolution as fallback and leaves other hosts alone', () => {
    expect(artworkSources('http://imge.kugou.com/stdmusic/{size}/a.jpg', 'other.jpg')).toEqual([
      'https://imge.kugou.com/stdmusic/800/a.jpg', 'https://imge.kugou.com/stdmusic/480/a.jpg', 'other.jpg',
    ]);
    expect(artworkSources('https://example.com/path/480/a.jpg')).toEqual(['https://example.com/path/480/a.jpg']);
  });

  it('shares portrait requests, keeps collaborators separate and replaces temporary track artwork with the album jacket', async () => {
    vi.spyOn(kugouApi, 'getAlbumArtwork').mockResolvedValue('album.jpg');
    const details = vi.spyOn(kugouApi, 'getArtistDetail').mockImplementation(async id =>
      ({ id, avatar:id + '.jpg' } as ArtistDetail));
    const art = songArtwork(fixture('A'));
    await Promise.all([art.artists[0].load(), art.artists[1].load(), art.resolve()]);
    expect(details).toHaveBeenCalledTimes(2);
    expect(art.artists.map(person => person.entry.avatar)).toEqual(['1.jpg','2.jpg']);
    expect(art.album.image).toBe('album.jpg');
  });
});
