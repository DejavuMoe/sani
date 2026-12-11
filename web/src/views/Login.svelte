<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import AuthShell from '../components/AuthShell.svelte';
  import Button from '../components/Button.svelte';
  import { api, ApiError } from '../lib/api';
  import Icon from '../components/Icon.svelte';
  import { AuthForm } from '../lib/auth-form.svelte';
  import { capsLock } from '../lib/caps-lock';
  import { errorText, t } from '../lib/i18n.svelte';
  import { session } from '../lib/session.svelte';

  const auth = new AuthForm();
  let password = $state('');
  let caps = $state(false);
  let shake = $state(false);
  let field = $state<HTMLInputElement>();

  onDestroy(() => auth.destroy());
  onMount(() => { void tick().then(() => field?.focus()); });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!password || !auth.beginSubmit()) return;
    try {
      await api.login(password);
      await session.enter();
      auth.reset();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'unknown';
      if (code === 'rate_limited' && err instanceof ApiError) auth.rateLimit(err.retryAfter ?? 60);
      else auth.fail('other', code === 'wrong_password' ? t('auth.wrong') : errorText(code));
      shake = true;
      field?.select();
    }
  }
</script>

<AuthShell>
  <form novalidate class="form" onsubmit={submit}>
    <h1 class="sr-only">Sani</h1>
    {#if session.expired}<p class="notice">{t('auth.expired')}</p>{/if}
    <!-- Lets password managers file the credential under a stable name. -->
    <input class="sr-only" type="text" name="username" autocomplete="username" value="sani" readonly tabindex="-1" aria-hidden="true" />
    <label class="label" for="password">{t('auth.password')}</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input
      bind:this={field}
      bind:value={password}
      id="password"
      name="password"
      class={['field', shake && 'shake']}
      type="password"
      autocomplete="current-password"
      autofocus
      aria-invalid={!!auth.error || undefined}
      aria-describedby={[auth.error && 'login-error', caps && 'login-caps'].filter(Boolean).join(' ') || undefined}
      oninput={() => auth.edited('other')}
      onanimationend={() => (shake = false)}
      use:capsLock={(on) => (caps = on)}
    />
    {#if caps}<p class="caps-lock" id="login-caps" role="status"><Icon name="alert" size={14} />{t('auth.capsLock')}</p>{/if}
    {#if auth.error}<p class="error-text" id="login-error" role="alert">{auth.error.text}</p>{/if}
    <Button type="submit" variant="primary" size="lg" loading={auth.busy} disabled={auth.locked}>
      {auth.busy ? t('auth.signingIn') : t('auth.signIn')}
    </Button>
  </form>
</AuthShell>

<style>
  .form {
    display: flex;
    flex-direction: column;
    margin-top: 32px;
  }

  .notice {
    margin-bottom: 18px;
    padding: 10px 12px;
    border-radius: var(--radius);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: 13px;
  }

  .field {
    height: var(--control-field);
    font-size: var(--input-font-size, 16px);
  }

  .form :global(.btn) {
    margin-top: 16px;
  }

  .shake {
    animation: shake 360ms var(--ease);
  }

  @keyframes shake {
    20% {
      transform: translateX(-5px);
    }
    40% {
      transform: translateX(4px);
    }
    60% {
      transform: translateX(-3px);
    }
    80% {
      transform: translateX(2px);
    }
  }
  form :global(.btn) { --control-size: var(--control-field); }
</style>
