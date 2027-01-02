import { onScopeDispose } from 'vue';

const navigationKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' ']);

export function phoneKeyboardActive() {
  return document.documentElement.classList.contains('phone-keyboard');
}

// Include dialogs mounted outside PhoneShell and menus teleported to body.
// A WebView can keep :focus after a tap, even after the menu is dismissed.
export function usePhoneInputMode() {
  const classes = document.documentElement.classList;
  classes.add('phone-ui');
  function pointer() {
    classes.remove('phone-keyboard');
  }
  function keydown(event: KeyboardEvent) {
    if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key !== 'Tab') {
      if (!navigationKeys.has(event.key)) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
        event.target.matches('textarea, input:not([type=range]):not([type=checkbox])'))) return;
    }
    classes.add('phone-keyboard');
  }
  document.addEventListener('pointerdown', pointer, true);
  document.addEventListener('keydown', keydown, true);
  onScopeDispose(() => {
    document.removeEventListener('pointerdown', pointer, true);
    document.removeEventListener('keydown', keydown, true);
    classes.remove('phone-ui', 'phone-keyboard');
  });
}
