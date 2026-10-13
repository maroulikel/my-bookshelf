// Tracks whether the last thing the user did was press a key or point (mouse, touch, pen).
// Focus we move by script (dialogs opening, a sheet returning focus to its card) makes browsers
// draw the keyboard focus ring even after a tap or click; callers use this to skip it then.
let keyboard = false;

if (typeof window !== 'undefined') {
  addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key !== 'Shift') keyboard = true; }, true);
  addEventListener('pointerdown', () => { keyboard = false; }, true);
}

export const usedKeyboard = () => keyboard;

// Call right after a dialog opens: when the user pointed, drop the focus the dialog just gave its first
// control, so no ring shows. Keyboard users keep it.
export function dropPointerFocus() {
  if (!keyboard) document.activeElement?.blur?.();
}
