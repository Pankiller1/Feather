import type { I18nKey } from '@/i18n/messages';

// This is also the order for new profiles and for modes added after a backup.
export const stageModeLabels = {
  studio: 'desktop.stage.modeStudio',
  centered: 'desktop.stage.modeCentered',
  vinyl: 'desktop.stage.modeVinyl',
  covers: 'desktop.stage.modeCovers',
  solo: 'desktop.stage.modeSolo',
  theater: 'desktop.stage.modeTheater',
  ktv: 'desktop.stage.modeKtv',
  rain: 'desktop.stage.modeRain',
  dialogue: 'desktop.stage.modeDialogue',
} as const satisfies Record<string, I18nKey>;

export type DesktopImmersiveMode = keyof typeof stageModeLabels;
export interface StagePreference {
  id: DesktopImmersiveMode;
  quick: boolean;
}

export function isStageMode(id: unknown): id is DesktopImmersiveMode {
  return typeof id === 'string' && Object.hasOwn(stageModeLabels, id);
}

// Keep a single order, so removing and restoring a shortcut preserves its place.
export function normalizeStageLayout(input?: unknown): StagePreference[] {
  const modes = new Map<DesktopImmersiveMode, boolean>();
  if (Array.isArray(input)) {
    for (const item of input) {
      if (isStageMode(item?.id) && !modes.has(item.id)) modes.set(item.id, item.quick !== false);
    }
  }
  for (const id of Object.keys(stageModeLabels)) {
    if (isStageMode(id) && !modes.has(id)) modes.set(id, true);
  }
  return Array.from(modes, ([id, quick]) => ({ id, quick }));
}
