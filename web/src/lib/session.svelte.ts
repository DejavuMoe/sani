import { api, ApiError, setUnauthorizedHandler, type Config } from './api';
import { errorText } from './i18n.svelte';
import { links } from './links.svelte';
import { toasts } from './toast.svelte';

type SessionState = 'loading' | 'setup' | 'login' | 'ready' | 'offline';

export type SessionModel =
  | { kind: 'loading' }
  | { kind: 'setup' }
  | { kind: 'login' }
  | { kind: 'ready'; config: Config }
  | { kind: 'reauth'; config: Config }
  | { kind: 'offline' };

export class Session {
  model = $state<SessionModel>({ kind: 'loading' });

  constructor(registerUnauthorized = true) {
    if (registerUnauthorized) {
      setUnauthorizedHandler(() => this.expire());
    }
  }

  get state(): SessionState {
    return this.model.kind === 'reauth' ? 'login' : this.model.kind;
  }

  /** Set when the session ended on its own, so sign-in can say why. */
  get expired(): boolean {
    return this.model.kind === 'reauth';
  }

  /** Whether private UI stays mounted (active or hidden behind re-auth). */
  get mounted(): boolean {
    return this.model.kind === 'ready' || this.model.kind === 'reauth';
  }

  get config(): Config | null {
    return this.model.kind === 'ready' || this.model.kind === 'reauth' ? this.model.config : null;
  }

  set config(config: Config | null) {
    if (config && (this.model.kind === 'ready' || this.model.kind === 'reauth')) {
      this.model = { kind: this.model.kind, config };
    }
  }

  expire(): void {
    if (this.model.kind === 'ready') {
      this.model = { kind: 'reauth', config: this.model.config };
    }
  }

  requireLogin(): void {
    if (this.model.kind === 'setup') {
      this.model = { kind: 'login' };
    }
  }

  async boot() {
    try {
      const s = await api.session();
      if (s.needsSetup) this.model = { kind: 'setup' };
      else if (!s.authenticated) this.model = { kind: 'login' };
      else await this.enter();
    } catch (err) {
      this.model = err instanceof ApiError && err.status === 401 && err.code === 'unauthorized'
        ? { kind: 'login' } : { kind: 'offline' };
    }
  }

  async enter() {
    const config = await api.config();
    this.model = { kind: 'ready', config };
  }

  async signOut() {
    try {
      await api.logout();
      links.reset();
      this.model = { kind: 'login' };
    } catch (error) {
      toasts.error(errorText(error instanceof ApiError ? error.code : 'unknown'));
    }
  }

  get origin(): string {
    return this.config?.baseUrl ?? location.origin;
  }
}

export const session = new Session();
