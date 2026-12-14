import { afterEach, describe, expect, it, vi } from 'vitest';
import { Prefs } from './prefs.svelte';

const LIGHT = '#f9f9fb';
const DARK = '#111113';

/**
 * Just enough of a browser for prefs: the inline bootstrap in index.html has
 * already set data-theme, and the theme-color meta still has its light value.
 */
function browser({ stored = null, systemDark = false, theme }: { stored?: string | null; systemDark?: boolean; theme?: 'light' | 'dark' }) {
  const listeners: ((e: { matches: boolean }) => void)[] = [];
  const media = { matches: systemDark, addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.push(fn) };
  const meta = { content: LIGHT, setAttribute(name: string, value: string) { if (name === 'content') this.content = value; } };
  const root = { dataset: { theme } as Record<string, string | undefined>, classList: { add: vi.fn(), remove: vi.fn() } };
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'sani.theme' ? stored : null), setItem: vi.fn(), removeItem: vi.fn() });
  vi.stubGlobal('document', { documentElement: root, querySelector: (selector: string) => (selector === 'meta[name="theme-color"]' ? meta : null) });
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => { fn(); return 0; });
  return {
    meta,
    root,
    systemChanges(matches: boolean) {
      media.matches = matches;
      for (const fn of listeners) fn({ matches });
    },
  };
}

/** A fresh Prefs instance, as on page load: reads the browser once on construction. */
function boot() {
  return new Prefs();
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('theme-color', () => {
  it('turns dark on the first load of a stored dark theme', () => {
    const page = browser({ stored: 'dark', theme: 'dark' });
    boot();
    expect(page.meta.content).toBe(DARK);
  });

  it('turns dark on the first load when the system is dark', () => {
    const page = browser({ systemDark: true, theme: 'dark' });
    boot();
    expect(page.meta.content).toBe(DARK);
  });

  it('stays light on the first load of a light theme', () => {
    const page = browser({ stored: 'light', systemDark: true, theme: 'light' });
    boot();
    expect(page.meta.content).toBe(LIGHT);
  });

  it('is put right by apply even when the page theme already is', () => {
    const page = browser({ stored: 'dark', theme: 'dark' });
    const prefs = boot();
    page.meta.content = LIGHT;
    prefs.apply();
    expect(page.root.dataset.theme).toBe('dark');
    expect(page.meta.content).toBe(DARK);
  });

  it('follows the chosen theme', () => {
    const page = browser({ theme: 'light' });
    const prefs = boot();
    prefs.setTheme('dark');
    expect([page.root.dataset.theme, page.meta.content]).toEqual(['dark', DARK]);
    prefs.setTheme('light');
    expect([page.root.dataset.theme, page.meta.content]).toEqual(['light', LIGHT]);
  });

  it('follows the system while the theme is system', () => {
    const page = browser({ theme: 'light' });
    boot();
    page.systemChanges(true);
    expect([page.root.dataset.theme, page.meta.content]).toEqual(['dark', DARK]);
    page.systemChanges(false);
    expect([page.root.dataset.theme, page.meta.content]).toEqual(['light', LIGHT]);
  });
});
