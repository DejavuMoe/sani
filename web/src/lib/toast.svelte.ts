export interface ToastAction {
  label: string;
  run: () => unknown;
  /** ⌘Z / Ctrl+Z runs the newest showing action marked as an undo. */
  undo?: boolean;
}

interface Toast {
  id: number;
  message: string;
  detail?: string;
  tone: 'neutral' | 'success' | 'error';
  action?: ToastAction;
  duration: number;
}

/** Why a toast is held open: pointer over it, focus in it, or the tab hidden. */
type Hold = 'hover' | 'focus' | 'hidden';

let seq = 0;

class Toasts {
  items = $state<Toast[]>([]);
  private timers = new Map<number, ReturnType<typeof setTimeout>>();
  private due = new Map<number, number>();
  private left = new Map<number, number>();
  private holds = new Map<number, Set<Hold>>();

  constructor() {
    // Nobody can read or undo a toast in a hidden tab, so its time stops.
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      for (const toast of this.items) {
        if (document.hidden) this.pause(toast.id, 'hidden');
        else this.resume(toast.id, 'hidden');
      }
    });
  }

  show(message: string, opts: Partial<Omit<Toast, 'id' | 'message'>> = {}): number {
    const toast: Toast = { id: ++seq, message, tone: 'neutral', duration: opts.action ? 6000 : 3200, ...opts };
    // Keep the stack short; the newest message matters most.
    for (const old of this.items.slice(0, -2)) this.forget(old.id);
    this.items = [...this.items.slice(-2), toast];
    this.schedule(toast.id, toast.duration);
    if (typeof document !== 'undefined' && document.hidden) this.pause(toast.id, 'hidden');
    return toast.id;
  }

  success(message: string, opts: Partial<Omit<Toast, 'id' | 'message' | 'tone'>> = {}) {
    return this.show(message, { ...opts, tone: 'success' });
  }

  error(message: string, opts: Partial<Omit<Toast, 'id' | 'message' | 'tone'>> = {}) {
    return this.show(message, { duration: 5000, ...opts, tone: 'error' });
  }

  dismiss(id: number) {
    this.forget(id);
    this.items = this.items.filter((t) => t.id !== id);
  }

  /**
   * Turn a toast still on screen into another message in the same place, as
   * when a deletion it announced fails; a new toast when it is already gone.
   */
  replace(id: number, message: string, opts: Partial<Omit<Toast, 'id' | 'message'>> = {}): number {
    if (!this.items.some((t) => t.id === id)) return this.show(message, opts);
    const toast: Toast = { id, message, tone: 'neutral', duration: opts.action ? 6000 : 3200, ...opts };
    this.items = this.items.map((t) => (t.id === id ? toast : t));
    // A toast held by the pointer, focus or a hidden tab keeps waiting.
    if (this.holds.get(id)?.size) this.left.set(id, toast.duration);
    else this.schedule(id, toast.duration);
    return id;
  }

  /** Run the newest undo on screen; false when there is none. */
  undo(): boolean {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const { id, action } = this.items[i];
      if (!action?.undo) continue;
      this.dismiss(id);
      void action.run();
      return true;
    }
    return false;
  }

  /** Hold a toast open; it keeps its remaining time for later. */
  pause(id: number, reason: Hold = 'hover') {
    let holds = this.holds.get(id);
    if (!holds) this.holds.set(id, (holds = new Set()));
    if (!holds.size) {
      clearTimeout(this.timers.get(id));
      this.left.set(id, Math.max(0, (this.due.get(id) ?? Date.now()) - Date.now()));
    }
    holds.add(reason);
  }

  resume(id: number, reason: Hold = 'hover') {
    const holds = this.holds.get(id);
    if (!holds?.delete(reason) || holds.size) return;
    // Leave a moment to finish reading after the pointer or focus leaves.
    this.schedule(id, Math.max(this.left.get(id) ?? 0, 1500));
  }

  private schedule(id: number, ms: number) {
    clearTimeout(this.timers.get(id));
    this.due.set(id, Date.now() + ms);
    this.timers.set(
      id,
      setTimeout(() => this.dismiss(id), ms),
    );
  }

  private forget(id: number) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.due.delete(id);
    this.left.delete(id);
    this.holds.delete(id);
  }
}

export const toasts = new Toasts();
