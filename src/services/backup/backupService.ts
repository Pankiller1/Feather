import { echoSystem } from '@/native/echoSystem';
import { cleanDialogueBackup, exportDialogueRoles, saveDialogueRoles, type DialogueBackup } from '../dialogueRoles';
import type { PersistedListeningStatsV2 } from '@/stores/stats';
import type { PersistedSettings } from '@/stores/settings';
import type { PinnedSource } from '@/types/music';

const PINNED_STORAGE_KEY = 'unblock.pinned.v2';

export interface PureToneBackupPayload {
  app: 'Feather' | 'MELUNE' | 'PureTone';
  schemaVersion: 1;
  exportedAt: string;
  /** Strictly excludes account cookies / tokens for privacy safety */
  stats: Partial<PersistedListeningStatsV2>;
  settings: Partial<PersistedSettings>;
  pinnedSources: Record<string, PinnedSource>;
  dialogueRoles?: DialogueBackup;
}

/**
 * Pure serializer producing a clean, token-free Feather JSON backup.
 */
export function buildPureToneBackupJson(input: {
  stats: Partial<PersistedListeningStatsV2>;
  settings: Partial<PersistedSettings>;
  pinnedSources: Record<string, PinnedSource>;
  dialogueRoles?: DialogueBackup;
}): string {
  const payload: PureToneBackupPayload = {
    app: 'Feather',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    stats: input.stats,
    settings: input.settings,
    pinnedSources: input.pinnedSources,
    dialogueRoles: input.dialogueRoles,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Pure parser & validator supporting Feather and legacy `MELUNE` / `PureTone` backup JSON.
 */
export function parsePureToneBackupJson(raw: string): PureToneBackupPayload {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw new Error('请粘贴有效的 Feather 备份 JSON 内容');
  }
  let parsed: any;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('JSON 格式错误，请检查是否完整复制');
  }
  if (!parsed || typeof parsed !== 'object' || (parsed.app !== 'Feather' && parsed.app !== 'MELUNE' && parsed.app !== 'PureTone')) {
    throw new Error('非 Feather 备份格式（缺少 app 标识）');
  }
  const stats = parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {};
  const settings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
  const pinnedSources =
    parsed.pinnedSources && typeof parsed.pinnedSources === 'object' ? parsed.pinnedSources : {};
  return {
    app: parsed.app,
    schemaVersion: 1,
    exportedAt: String(parsed.exportedAt || ''),
    stats,
    settings,
    pinnedSources,
    dialogueRoles: cleanDialogueBackup(parsed.dialogueRoles),
  };
}

export async function exportLocalBackupJson(
  statsSnapshot: Partial<PersistedListeningStatsV2>,
  settingsSnapshot: Partial<PersistedSettings>,
): Promise<string> {
  const pinnedSources = await echoSystem.kvGetJson<Record<string, PinnedSource>>(PINNED_STORAGE_KEY, {});
  return buildPureToneBackupJson({
    stats: statsSnapshot,
    settings: settingsSnapshot,
    pinnedSources,
    dialogueRoles: await exportDialogueRoles(),
  });
}

export async function restoreLocalBackupJson(
  raw: string,
  appliers: {
    applyStats: (s: Partial<PersistedListeningStatsV2>) => Promise<void>;
    applySettings: (s: Partial<PersistedSettings>) => Promise<void>;
  },
): Promise<{ pinnedCount: number; totalPlays: number }> {
  const backup = parsePureToneBackupJson(raw);
  await appliers.applyStats(backup.stats);
  await appliers.applySettings(backup.settings);
  for (const [track, roles] of Object.entries(backup.dialogueRoles ?? {})) {
    await saveDialogueRoles(track, roles);
  }
  const pinnedKeys = Object.keys(backup.pinnedSources);
  if (pinnedKeys.length > 0) {
    const existing = await echoSystem.kvGetJson<Record<string, PinnedSource>>(PINNED_STORAGE_KEY, {});
    await echoSystem.kvSetJson(PINNED_STORAGE_KEY, { ...existing, ...backup.pinnedSources });
  }
  return {
    pinnedCount: pinnedKeys.length,
    totalPlays: Number(backup.stats.totalPlays || 0),
  };
}
