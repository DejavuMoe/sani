/** A light tick under a finger, as a scrubbed chart crosses into the next
 * day; silent for mice, pens and devices that cannot vibrate. */
export function detent(e: PointerEvent) {
  if (e.pointerType !== 'touch') return;
  try {
    navigator.vibrate?.(4);
  } catch {
    /* not allowed in this context */
  }
}
