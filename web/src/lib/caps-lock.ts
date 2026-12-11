/**
 * Reports whether Caps Lock is on while a password field has focus, so a
 * rejected password comes with its likely reason before it is sent.
 */
export function capsLock(node: HTMLInputElement, report: (on: boolean) => void) {
  let last = false;
  const set = (on: boolean) => {
    if (on === last) return;
    last = on;
    report(on);
  };
  const check = (e: KeyboardEvent | MouseEvent) => set(e.getModifierState?.('CapsLock') ?? false);
  // A focused field that is removed (the sign-in view giving way to the app)
  // blurs in the middle of a DOM update, where state must not change; a
  // microtask later it may.
  const off = () => queueMicrotask(() => set(false));
  node.addEventListener('keydown', check);
  node.addEventListener('keyup', check);
  node.addEventListener('pointerdown', check);
  node.addEventListener('blur', off);
  return {
    destroy() {
      node.removeEventListener('keydown', check);
      node.removeEventListener('keyup', check);
      node.removeEventListener('pointerdown', check);
      node.removeEventListener('blur', off);
    },
  };
}
