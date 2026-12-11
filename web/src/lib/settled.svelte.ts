/**
 * Early reward, late punishment: a problem with a value shows once the
 * reader pauses (or leaves the field, via flush), never mid-keystroke, and
 * clears the moment the value is fixed. Validity for disabling an action
 * stays immediate; only the message waits. Call during component setup.
 */
export function settled<T>(value: () => T, invalid: (value: T) => boolean, delay = 600) {
  let shown = $state(false);
  $effect(() => {
    const v = value();
    if (!invalid(v)) {
      shown = false;
      return;
    }
    const timer = setTimeout(() => (shown = true), delay);
    return () => clearTimeout(timer);
  });
  return {
    get current() {
      return shown;
    },
    /** Show a pending problem now, as when focus leaves the field. A blur
     * can come while the field is being removed, in the middle of an update
     * where state must not change, so the change waits a microtask. */
    flush() {
      queueMicrotask(() => {
        if (invalid(value())) shown = true;
      });
    },
  };
}
