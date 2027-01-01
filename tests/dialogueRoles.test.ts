import { afterEach, describe, expect, it, vi } from 'vitest';
import { echoSystem } from '@/native/echoSystem';
import { exportLocalBackupJson, parsePureToneBackupJson, restoreLocalBackupJson } from '@/services/backup/backupService';
import { loadDialogueRoles, saveDialogueRoles } from '@/services/dialogueRoles';
import { applyDialogueRoles, assignDialogueRoles, prepareDialogue } from '@/utils/dialogueStage';

const source = ['男：灯下', '女：窗前', '女：窗外', '合：再见'].map((text, i) =>
  ({ text, startMs: i * 3000, endMs: i * 3000 + 2000 }));
const lines = prepareDialogue(source);
const roles = assignDialogueRoles({}, [lines[1]], 'left');
const track = 'netease:id:2';

afterEach(() => vi.restoreAllMocks());

describe('manual dialogue roles', () => {
  it('overrides tags, regroups both neighbours and leaves the automatic timeline intact', () => {
    const edited = applyDialogueRoles(lines, roles);
    expect(edited.map(l => [l.side, l.grouped])).toEqual([
      ['left', false], ['left', true], ['right', false], ['both', false],
    ]);
    expect(lines[2].grouped).toBe(true);
    expect(edited[1].typingAt).toEqual(lines[1].typingAt);
    expect(assignDialogueRoles(roles, [edited[1]], 'auto')).toEqual({});
    expect(assignDialogueRoles({}, [lines[0]], 'left')).toEqual({ [lines[0].roleKey]: 'left' });
  });

  it('assigns ranges and swaps effective sides without changing automatic or assigned duets', () => {
    const range = assignDialogueRoles({}, lines.slice(2), 'both');
    expect(Object.keys(range)).toHaveLength(2);
    const duet = assignDialogueRoles(roles, [lines[0]], 'both');
    const swapped = assignDialogueRoles(duet, applyDialogueRoles(lines, duet), 'swap');
    expect(applyDialogueRoles(lines, swapped).map(l => l.side)).toEqual(['both', 'right', 'left', 'both']);
    expect(swapped[lines[3].roleKey]).toBeUndefined();
    expect(assignDialogueRoles(swapped, [lines[0], lines[2]], 'auto')).toEqual({ [lines[1].roleKey]: 'right' });
  });

  it('matches timestamps and text across insertions, not unrelated lines or duplicate occurrences', () => {
    const edited = prepareDialogue([
      { ...source[0], startMs: 500 }, source[1], source[1],
      { ...source[1], text: '女：窗边' }, { ...source[1], startMs: 4000 },
    ]);
    expect(applyDialogueRoles(edited, roles).map(l => l.side)).toEqual(['left', 'left', 'right', 'right', 'right']);
    expect(new Set(edited.map(l => l.roleKey)).size).toBe(edited.length);
    expect(JSON.stringify(roles)).not.toContain('窗前');
  });

  it('queues writes, isolates tracks, removes empty records and restores only backed-up songs', async () => {
    const store = new Map<string, unknown>();
    vi.spyOn(echoSystem, 'kvKeys').mockImplementation(async (prefix = '') => [...store.keys()].filter(k => k.startsWith(prefix)));
    vi.spyOn(echoSystem, 'kvGetJson').mockImplementation(async (k, fallback) => store.get(k) ?? fallback);
    vi.spyOn(echoSystem, 'kvSetJson').mockImplementation(async (k, v) => { store.set(k, v); });
    vi.spyOn(echoSystem, 'kvDelete').mockImplementation(async k => { store.delete(k); });
    expect(await loadDialogueRoles(track)).toEqual({});
    expect(store.size).toBe(0);
    const first = saveDialogueRoles(track, assignDialogueRoles({}, lines, 'both'));
    const second = saveDialogueRoles(track, roles);
    expect(await loadDialogueRoles(track)).toEqual(roles);
    await Promise.all([first, second]);
    const raw = await exportLocalBackupJson({}, {});
    expect(parsePureToneBackupJson(raw).dialogueRoles).toEqual({ [track]: roles });
    await saveDialogueRoles(track, {});
    expect(store.size).toBe(0);
    const other = 'hash:2';
    await saveDialogueRoles(other, roles);
    const appliers = { applySettings: async () => {}, applyStats: async () => {} };
    await restoreLocalBackupJson(raw, appliers);
    await restoreLocalBackupJson('{"app":"PureTone"}', appliers);
    expect(await loadDialogueRoles(other)).toEqual(roles);
    expect(await loadDialogueRoles(track)).toEqual(roles);
  });

  it('filters unknown backup fields, invalid track keys and malformed role maps', () => {
    const raw = JSON.stringify({ app: 'Feather', dialogueRoles: {
      [track]: { ...roles, [lines[0].roleKey]: 'blue', bad: 'right' }, 'settings.v1': roles, 'id:x': null,
    } });
    expect(parsePureToneBackupJson(raw).dialogueRoles).toEqual({ [track]: roles });
  });
});
