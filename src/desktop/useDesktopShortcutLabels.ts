import { useSettingsStore } from '@/stores/settings';
import { useDesktopStore } from './desktopState';
import { DEFAULT_DESKTOP_SHORTCUTS, formatComboDisplay, type DesktopShortcutActionId } from './useDesktopShortcuts';

const historyKeys = { historyBack: 'Alt+ArrowLeft', historyForward: 'Alt+ArrowRight' };
type Shortcut = DesktopShortcutActionId | keyof typeof historyKeys;

export function useDesktopShortcutLabels() {
  const settings = useSettingsStore();
  const desktop = useDesktopStore();

  function shortcut(id: Shortcut) {
    if (!settings.desktopGlobalShortcuts) return '';
    const combo = id === 'historyBack' || id === 'historyForward'
      ? historyKeys[id]
      : settings.desktopCustomShortcuts[id] || DEFAULT_DESKTOP_SHORTCUTS[id];
    return formatComboDisplay(combo, desktop.isMac);
  }

  function withShortcut(label: string, id: Shortcut) {
    const keys = shortcut(id);
    return keys ? `${label} (${keys})` : label;
  }

  return { shortcut, withShortcut };
}
