import type { LinkKind } from './api';
import { router } from './router.svelte';

/** Something the dashboard should do for another part of the app. */
export type Intent =
  | { kind: 'compose'; mode: LinkKind }
  | { kind: 'shorten'; url: string }
  | { kind: 'search'; query: string }
  | { kind: 'open'; id: number };

/** Small bits of app-wide UI state. */
class UI {
  shortcuts = $state(false);
  palette = $state(false);
  /** Waiting for the dashboard to act on it; cleared once it has. */
  intent = $state<Intent | null>(null);

  /** Ask the dashboard to act, going there first from another page. */
  dispatch(intent: Intent) {
    this.intent = intent;
    if (router.current.name !== 'links') router.go('/');
  }
}

export const ui = new UI();
