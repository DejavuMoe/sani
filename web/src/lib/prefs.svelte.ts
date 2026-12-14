export type ThemePref = 'system' | 'light' | 'dark';

/** The browser chrome around the page (the theme-color meta in index.html). */
const chrome = { light: '#f9f9fb', dark: '#111113' } as const;

function readTheme(): ThemePref {
  try {
    const v = localStorage.getItem('sani.theme');
    if (v === 'light' || v === 'dark') return v;
  } catch {
    /* storage unavailable */
  }
  return 'system';
}

/** Colors the browser chrome like the page; index.html starts it light. */
export function syncThemeColor(theme: 'light' | 'dark') {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', chrome[theme]);
}

export class Prefs {
  theme = $state<ThemePref>(readTheme());
  private readonly media = matchMedia('(prefers-color-scheme: dark)');

  constructor() {
    this.media.addEventListener('change', () => this.apply());
    // The inline bootstrap set the page theme; the chrome follows it from the start.
    syncThemeColor(this.current());
  }

  setTheme(theme: ThemePref) {
    this.theme = theme;
    try {
      if (theme === 'system') localStorage.removeItem('sani.theme');
      else localStorage.setItem('sani.theme', theme);
    } catch {
      /* storage unavailable */
    }
    this.apply();
  }

  /** Cycle system → light → dark, for the header toggle. */
  cycleTheme() {
    const order: ThemePref[] = ['system', 'light', 'dark'];
    this.setTheme(order[(order.indexOf(this.theme) + 1) % order.length]);
  }

  apply() {
    const root = document.documentElement;
    const next = this.current();
    syncThemeColor(next);
    if (root.dataset.theme === next) return;
    // Swap colors in one frame instead of letting every transition animate.
    root.classList.add('theme-switching');
    root.dataset.theme = next;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
  }

  private current(): 'light' | 'dark' {
    return this.theme === 'system' ? (this.media.matches ? 'dark' : 'light') : this.theme;
  }
}

export const prefs = typeof matchMedia === 'function' ? new Prefs() : (undefined as unknown as Prefs);
