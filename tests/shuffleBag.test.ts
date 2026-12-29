import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { usePlayerStore } from '@/stores/player';
import type { Song } from '@/types/music';
import {
  createShuffleBag,
  createShuffleBagForQueue,
  removeIndexFromShuffleBag,
  shiftShuffleBagForInsert,
  shuffleArray,
  shuffleWeight,
} from '@/utils/shuffleBag';

const rootDir = path.resolve(__dirname, '..');
const readText = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('Shuffle bag (Fisher-Yates) playback order', () => {
  it('1. shuffles without losing or duplicating items', () => {
    const input = Array.from({ length: 50 }, (_, i) => i);
    const out = shuffleArray(input, seededRandom(42));
    expect(out).toHaveLength(input.length);
    expect([...out].sort((a, b) => a - b)).toEqual(input);
    expect(input).toEqual(Array.from({ length: 50 }, (_, i) => i));
  });

  it('2. excludes the current track and plays every other track exactly once per cycle', () => {
    const random = seededRandom(7);
    let current = 3;
    let bag = createShuffleBag(8, current, random);
    expect(bag).not.toContain(current);
    expect([...bag].sort((a, b) => a - b)).toEqual([0, 1, 2, 4, 5, 6, 7]);

    const cycle: number[] = [current];
    while (bag.length) {
      const next = bag[0];
      bag = bag.slice(1);
      expect(next).not.toBe(current);
      current = next;
      cycle.push(current);
    }
    // First cycle covers all 8 tracks with zero repeats.
    expect(new Set(cycle).size).toBe(8);
    expect(cycle).toHaveLength(8);
    // Starting the next cycle excludes the last track and contains the rest.
    const nextCycleBag = createShuffleBag(8, current, random);
    expect(nextCycleBag).not.toContain(current);
    expect(nextCycleBag).toHaveLength(7);
  });

  it('3. keeps later orders diversified across cycles instead of rotating in a fixed sequence', () => {
    const random = seededRandom(2026);
    const orders = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      orders.add(createShuffleBag(12, 0, random).join(','));
    }
    expect(orders.size).toBeGreaterThan(15);
  });

  it('4. keeps bag indices aligned when queue items are removed or inserted', () => {
    expect(removeIndexFromShuffleBag([0, 2, 4, 6], 2)).toEqual([0, 3, 5]);
    expect(shiftShuffleBagForInsert([0, 2, 4], 2)).toEqual([0, 3, 5]);
  });

  it('5. player store exposes shuffle cycle order for cover rail', async () => {
    setActivePinia(createPinia());
    const player = usePlayerStore();
    const makeSong = (n: number) => ({
      id: `order-${n}`,
      hash: `H${n}`,
      title: `Song ${n}`,
      artist: 'Artist',
      album: 'Album',
      duration: 200,
      coverUrl: '',
    });
    player.queue = Array.from({ length: 6 }, (_, i) => makeSong(i));
    player.currentIndex = 3;
    player.playMode = 'shuffle';
    await nextTick();

    const order = [...player.shufflePlaybackOrder];
    expect(order).toHaveLength(6);
    expect(order[0]).toBe(3);
    expect([...order].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);

    player.playMode = 'sequence';
    await nextTick();
    expect(player.shufflePlaybackOrder).toEqual([]);
  });

  it('6. player store uses the bag instead of fresh Math.random per step and supports Play Next', () => {
    const player = readText('src/stores/player.ts');
    expect(player).toContain('createShuffleBag');
    expect(player).toContain('ensureShuffleBag');
    expect(player).toContain('consumeShuffleIndex');
    expect(player).toContain('handleShuffleAfterQueueRemove');
    expect(player).toContain('handleShuffleAfterQueueInsert');
    expect(player).not.toContain('Math.floor(Math.random() * queue.value.length)');
    expect(player).toContain("playMode.value === 'shuffle'");
  });
});

describe('Smart shuffle', () => {
  const now = Date.UTC(2026, 11, 30);
  const hour = 3_600_000;
  const tracks = (length: number) => Array.from({ length }, (_, i) => ({
    id: String(i), hash: 'H' + i, title: 'Song ' + i, artist: 'Artist ' + i, album: 'Album ' + i,
    duration: 200, coverUrl: '',
  }));

  it('uses time since the last qualified play and boosts low counts without penalizing old favorites', () => {
    const weight = (hours: number, count = 100) => shuffleWeight({ count, lastPlayedAt: now - hours * hour }, now);
    expect([0, 1, 6, 24, 72, 168, 336, 720, 2160].map(age => weight(age)))
      .toEqual([0.2, 0.4, 0.6, 0.8, 0.9, 1.1, 1.2, 1.35, 1.5]);
    expect(weight(24, 3)).toBeCloseTo(0.8 * 1.15);
    expect(weight(24, 10)).toBeCloseTo(0.8 * 1.05);
    expect(weight(24, 11)).toBe(weight(24, 1000));
    expect(weight(2160, 1)).toBe(1.6);
    expect(shuffleWeight(undefined, now)).toBe(1.6);
  });

  it('weights even the first draw by listening key without excluding recent songs', () => {
    const songs = tracks(2);
    const stats = { h0: { count: 15, lastPlayedAt: now } };
    const random = seededRandom(32);
    let recentFirst = 0;
    for (let i = 0; i < 3000; i++) {
      const order = createShuffleBagForQueue(songs, { stats, now, random });
      if (order[0] === 0) recentFirst++;
    }
    // Relative weights 0.2 and 1.6 give the recent song a 1/9 chance.
    expect(recentFirst / 3000).toBeCloseTo(1 / 9, 1);
  });

  it('spaces shared performers for four tracks and albums for six, including the anchor', () => {
    const songs: Song[] = tracks(12);
    songs[0].artists = [{ name: 'Duet', id: 'a' }, { name: 'Guest', id: 'b' }];
    songs[11].artist = 'Someone / GUEST';
    songs[0].albumId = songs[10].albumId = '123';
    // With no swaps the highest indices would be played first.
    const order = createShuffleBagForQueue(songs, { currentIndex: 0, random: () => 0.999 });
    expect(order.slice(0, 7)).toEqual([9, 8, 7, 6, 11, 5, 10]);
  });

  it('protects the cycle boundary and honors pins even if they conflict with history', () => {
    const songs = tracks(20);
    songs[1].hash = songs[18].hash.toLowerCase();
    for (let seed = 1; seed <= 20; seed++) {
      const order = createShuffleBagForQueue(songs, {
        currentIndex: 19, history: [15, 16, 17, 18], random: seededRandom(seed),
      });
      expect(order.slice(0, 4).every(i => i < 16 && i !== 1)).toBe(true);
      expect(order.slice().sort((a, b) => a - b)).toEqual(songs.slice(0, 19).map((_, i) => i));
    }
    songs[15].artist = songs[18].artist;
    const pinned = createShuffleBagForQueue(songs, {
      currentIndex: 19, history: [16, 17, 18], pinned: [18, 17], random: () => 0.999,
    });
    expect(pinned.slice(0, 4)).toEqual([18, 17, 14, 13]);
    expect(new Set(pinned).size).toBe(19);
  });

  it('does not treat missing local metadata as a shared artist or album', () => {
    const songs = tracks(4);
    for (const i of [0, 3]) {
      songs[i].artist = '未知歌手';
      songs[i].album = '本地音乐';
    }
    expect(createShuffleBagForQueue(songs, { currentIndex: 0, random: () => 0.999 })).toEqual([3, 2, 1]);
  });

  it('relaxes impossible gaps gradually and keeps duplicate rows in small and uniform queues', () => {
    const songs = tracks(10).map((song, i) => ({ ...song, album: 'Same', artist: String(i % 2) }));
    const order = createShuffleBagForQueue(songs, { currentIndex: 0, random: seededRandom(1) });
    expect(order.map(i => songs[i].artist).join('')).toBe('101010101');
    expect(createShuffleBagForQueue([])).toEqual([]);
    expect(createShuffleBagForQueue([songs[0]], { currentIndex: 0 })).toEqual([]);
    expect(createShuffleBagForQueue([songs[0], songs[0]], { currentIndex: 0 })).toEqual([1]);
    const repeated = Array<Song>(5000).fill(songs[0]);
    const large = createShuffleBagForQueue(repeated, { random: seededRandom(123) });
    expect(large).toHaveLength(repeated.length);
    expect(new Set(large).size).toBe(repeated.length);
  });
});
