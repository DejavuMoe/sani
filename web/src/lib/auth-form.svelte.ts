import { t } from './i18n.svelte';

export type AuthFormState<Field extends string = 'other'> =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'rateLimited'; remaining: number }
  | { kind: 'error'; field: Field; text: string };

export class AuthForm<Field extends string = 'other'> {
  state = $state<AuthFormState<Field>>({ kind: 'idle' });
  private timer: ReturnType<typeof setInterval> | undefined;

  get busy(): boolean {
    return this.state.kind === 'submitting';
  }

  get locked(): boolean {
    return this.state.kind === 'rateLimited';
  }

  get wait(): number {
    return this.state.kind === 'rateLimited' ? this.state.remaining : 0;
  }

  get error(): { field: Field; text: string } | null {
    if (this.state.kind === 'error') return { field: this.state.field, text: this.state.text };
    if (this.state.kind === 'rateLimited') {
      return { field: 'other' as Field, text: t('auth.rateLimited', { s: this.state.remaining }) };
    }
    return null;
  }

  beginSubmit(): boolean {
    if (this.busy || this.locked) return false;
    this.state = { kind: 'submitting' };
    return true;
  }

  fail(field: Field, text: string): void {
    this.clearTimer();
    this.state = { kind: 'error', field, text };
  }

  /** The reader changed what an error was about, so it no longer applies;
   * a rate limit keeps counting down. */
  edited(...fields: Field[]): void {
    if (this.state.kind === 'error' && fields.includes(this.state.field)) this.state = { kind: 'idle' };
  }

  rateLimit(seconds: number): void {
    this.clearTimer();
    const initial = Math.max(1, Math.ceil(seconds));
    this.state = { kind: 'rateLimited', remaining: initial };
    this.timer = setInterval(() => {
      if (this.state.kind !== 'rateLimited') {
        this.clearTimer();
        return;
      }
      const next = this.state.remaining - 1;
      if (next <= 0) {
        this.clearTimer();
        this.state = { kind: 'idle' };
      } else {
        this.state = { kind: 'rateLimited', remaining: next };
      }
    }, 1000);
  }

  reset(): void {
    this.clearTimer();
    this.state = { kind: 'idle' };
  }

  destroy(): void {
    this.clearTimer();
  }

  private clearTimer(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
