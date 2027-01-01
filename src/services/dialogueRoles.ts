import { echoSystem } from '@/native/echoSystem';
import type { DialogueRoles } from '@/utils/dialogueStage';

const prefix = 'dialogue.roles.v1:';
export type DialogueBackup = Record<string, DialogueRoles>;

function cleanRoles(value: unknown): DialogueRoles {
  const roles: DialogueRoles = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return roles;
  for (const [key, side] of Object.entries(value)) {
    if (/^-?\d+:[0-9a-f]{8}(:\d+)?$/.test(key) &&
        (side === 'left' || side === 'right' || side === 'both')) roles[key] = side;
  }
  return roles;
}

export function cleanDialogueBackup(value: unknown): DialogueBackup | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const songs: DialogueBackup = {};
  for (const [track, raw] of Object.entries(value)) {
    if (!/^(?:hash|(?:[\w-]+:)?id|meta):.+$/.test(track)) continue;
    const roles = cleanRoles(raw);
    if (Object.keys(roles).length) songs[track] = roles;
  }
  return Object.keys(songs).length ? songs : undefined;
}

// Native KV writes are asynchronous. Keep rapid edits, remounts and exports in order.
let pending = Promise.resolve();

export function saveDialogueRoles(track: string, roles: DialogueRoles) {
  const write = pending.then(() => Object.keys(roles).length
    ? echoSystem.kvSetJson(prefix + track, roles)
    : echoSystem.kvDelete(prefix + track));
  pending = write.catch(() => {});
  return write;
}

export async function loadDialogueRoles(track: string) {
  await pending;
  return cleanRoles(await echoSystem.kvGetJson(prefix + track, {}));
}

export async function exportDialogueRoles() {
  await pending;
  const keys = (await echoSystem.kvKeys(prefix)).filter(key => key.startsWith(prefix));
  const songs: DialogueBackup = {};
  for (let i = 0; i < keys.length; i += 24) {
    await Promise.all(keys.slice(i, i + 24).map(async key => {
      const track = key.slice(prefix.length);
      songs[track] = await loadDialogueRoles(track);
    }));
  }
  return cleanDialogueBackup(songs);
}
