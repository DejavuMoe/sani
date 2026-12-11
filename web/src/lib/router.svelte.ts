import { flushSync, tick } from 'svelte';
import { editor } from './editor.svelte';
/*
 * A tiny history router. The app lives under /admin/; everything after it
 * is a client route. Each entry remembers its scroll position, so Back
 * lands where the reader left; a #hash names a section to reveal.
 */

const BASE = '/admin';
const SCROLLS_KEY = 'sani.scroll';

type RouteName = 'links' | 'settings' | 'new';

/** Depth decides which way a page change slides. */
const depth: Record<RouteName, number> = { links: 0, new: 0, settings: 1 };

function parse(): { name: RouteName; params: URLSearchParams } {
  const path = location.pathname.replace(/\/+$/, '');
  const rest = path.startsWith(BASE) ? path.slice(BASE.length) : path;
  const params = new URLSearchParams(location.search);
  switch (rest) {
    case '/settings':
      return { name: 'settings', params };
    case '/new':
      return { name: 'new', params };
    default:
      return { name: 'links', params };
  }
}

function readScrolls(): Map<number, number> {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(SCROLLS_KEY) ?? '{}');
    if (saved && typeof saved === 'object') {
      return new Map(Object.entries(saved).filter(([, y]) => typeof y === 'number').map(([i, y]) => [Number(i), y as number]));
    }
  } catch {
    /* storage unavailable */
  }
  return new Map();
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

type TransitionDocument = Document & { startViewTransition?: (update: () => void | Promise<void>) => { finished: Promise<void> } };

class Router {
  current = $state(parse());

  /** The last page change came from Back or Forward rather than a link. */
  traversed = false;

  private index = typeof history.state?.saniIndex === 'number' ? history.state.saniIndex : 0;
  private reverting = false;
  /** Scroll position per history entry, kept for reloads in this tab. */
  private scrolls = readScrolls();
  /** Route per history entry, so Back can tell where it leads. */
  private names = new Map<number, RouteName>();
  /** Pages that write their state into the entry before a link leaves it. */
  private leaving = new Set<() => void>();

  constructor() {
    history.replaceState({ ...history.state, saniIndex: this.index }, '');
    // The app restores positions itself, once each page has rendered.
    history.scrollRestoration = 'manual';
    this.names.set(this.index, this.current.name);
    addEventListener('pagehide', () => this.saveScroll());
    addEventListener('popstate', () => {
      const index = history.state?.saniIndex;
      if (this.reverting) { this.reverting = false; return; }
      if (typeof index === 'number' && editor.check?.()) {
        const delta = index - this.index;
        if (!delta) return;
        this.reverting = true;
        history.go(-delta);
        editor.request(() => history.go(delta));
        return;
      }
      this.saveScroll();
      this.traversed = true;
      const from = this.current.name;
      this.index = typeof index === 'number' ? index : this.index;
      const next = parse();
      this.names.set(this.index, next.name);
      this.commit(() => (this.current = next), from, next.name, () => void this.restoreScroll());
    });
    if (this.scrolls.has(this.index) && !location.hash) void this.restoreScroll(3000);
  }

  go(to: string, opts: { replace?: boolean } = {}) {
    const url = to.startsWith(BASE) ? to : BASE + to;
    const target = new URL(url, location.origin);
    if (target.pathname + target.search === location.pathname + location.search) {
      if (target.hash === location.hash) {
        if (target.hash) this.reveal();
        return;
      }
    }
    editor.request(() => {
      for (const write of this.leaving) write();
      this.saveScroll();
      this.traversed = false;
      const from = this.current.name;
      if (!opts.replace) this.index++;
      history[opts.replace ? 'replaceState' : 'pushState']({ saniIndex: this.index }, '', url);
      const next = parse();
      this.names.set(this.index, next.name);
      this.scrolls.delete(this.index);
      this.commit(() => (this.current = next), from, next.name, () => {
        if (target.hash) this.reveal(from === next.name);
        else if (!opts.replace) scrollTo({ top: 0 });
      });
    });
  }

  /** Run before a link leaves the current entry; returns the undo. */
  beforeLeave(write: () => void): () => void {
    this.leaving.add(write);
    return () => void this.leaving.delete(write);
  }

  /** Swap the query string of the current entry without a new history step. */
  replaceQuery(search: string, route: RouteName = 'links') {
    if (this.current.name !== route) return;
    const query = search ? `?${search}` : '';
    if (query === location.search) return;
    try {
      history.replaceState(history.state, '', location.pathname + query + location.hash);
    } catch {
      /* Safari throttles rapid history writes; the next change catches up. */
    }
  }

  /** Scroll to and focus the section named by the URL hash. */
  reveal(smooth = true) {
    let id = '';
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    const el = id ? document.getElementById(id) : null;
    if (!el) return;
    el.scrollIntoView({ block: 'start', behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
    const heading = el.matches('h1, h2, h3') ? el : el.querySelector<HTMLElement>('h2, h3');
    heading?.focus({ preventScroll: true });
  }

  /** onclick handler for in-app anchors: keeps modifier-clicks native. */
  link = (e: MouseEvent) => {
    const a = e.currentTarget as HTMLAnchorElement;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.go(a.pathname + a.search + a.hash);
  };

  /** onclick handler for a Back link: returns through history when the
   * previous entry is the target, so its filters and scroll come back. */
  back = (e: MouseEvent) => {
    const a = e.currentTarget as HTMLAnchorElement;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (this.index > 0 && this.names.get(this.index - 1) === parseName(a.pathname)) history.back();
    else this.go(a.pathname + a.search);
  };

  private saveScroll() {
    this.scrolls.set(this.index, scrollY);
    try {
      sessionStorage.setItem(SCROLLS_KEY, JSON.stringify(Object.fromEntries([...this.scrolls].slice(-50))));
    } catch {
      /* storage unavailable */
    }
  }

  /** Restore the saved position once the page is tall enough to hold it. */
  private async restoreScroll(wait = 0) {
    if (wait) await tick();
    const y = this.scrolls.get(this.index) ?? 0;
    if (location.hash && !y) return this.reveal(false);
    const fits = () => document.documentElement.scrollHeight - innerHeight >= y - 1;
    if (fits() || !wait) { scrollTo({ top: y }); return; }
    // A reload rebuilds the list from the server; follow it as it grows.
    const until = Date.now() + wait;
    const watch = new ResizeObserver(() => {
      if (fits() || Date.now() > until) {
        watch.disconnect();
        scrollTo({ top: y });
      }
    });
    watch.observe(document.body);
    const stop = () => watch.disconnect();
    addEventListener('wheel', stop, { once: true, passive: true });
    addEventListener('touchstart', stop, { once: true, passive: true });
    addEventListener('keydown', stop, { once: true });
    setTimeout(stop, wait);
  }

  /** Change pages, inside a view transition that slides the way the reader
   * travels where supported; `after` runs once the new page is in the DOM. */
  private commit(update: () => void, from: RouteName, to: RouteName, after: () => void) {
    const run = () => {
      update();
      try {
        flushSync();
      } catch {
        // Called from an effect, where flushing is not allowed: the new page
        // is in the DOM after the next tick.
        return tick().then(after);
      }
      after();
    };
    const doc = document as TransitionDocument;
    if (from === to || !doc.startViewTransition || reducedMotion() || document.hidden) {
      void run();
      return;
    }
    const root = document.documentElement;
    root.dataset.nav = depth[to] >= depth[from] ? 'forward' : 'back';
    doc.startViewTransition(run).finished.finally(() => delete root.dataset.nav);
  }
}

function parseName(pathname: string): RouteName {
  const rest = pathname.replace(/\/+$/, '').slice(BASE.length);
  return rest === '/settings' ? 'settings' : rest === '/new' ? 'new' : 'links';
}

export const router = new Router();
