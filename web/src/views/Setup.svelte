<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import AuthShell from '../components/AuthShell.svelte';
  import Button from '../components/Button.svelte';
  import { api, ApiError } from '../lib/api';
  import Icon from '../components/Icon.svelte';
  import { AuthForm } from '../lib/auth-form.svelte';
  import { capsLock } from '../lib/caps-lock';
  import { errorText, t } from '../lib/i18n.svelte';
  import { session } from '../lib/session.svelte';

  // The startup log can print a link carrying the code in the fragment,
  // which never reaches a server. Take it, then drop it from the address bar.
  function codeFromHash() {
    const found = new URLSearchParams(location.hash.slice(1)).get('setup') ?? '';
    if (found) history.replaceState(history.state, '', location.pathname + location.search);
    return found;
  }

  const auth = new AuthForm<'code' | 'password' | 'confirm' | 'other'>();
  let code = $state(codeFromHash());
  let password = $state('');
  let confirm = $state('');
  let caps = $state(false);
  let codeField = $state<HTMLInputElement>();
  let passwordField = $state<HTMLInputElement>();

  onMount(() => (code ? passwordField : codeField)?.focus());
  onDestroy(() => auth.destroy());

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (auth.busy || auth.locked) return;
    if (!code.trim()) return auth.fail('code', t('setup.codeMissing'));
    if ([...password].length < 8) return auth.fail('password', t('setup.short'));
    if (password !== confirm) return auth.fail('confirm', t('setup.mismatch'));
    if (!auth.beginSubmit()) return;
    try {
      await api.setup(password, code);
      await session.enter();
      auth.reset();
    } catch (err) {
      const c = err instanceof ApiError ? err.code : 'unknown';
      if (c === 'already_setup') {
        auth.reset();
        session.requireLogin();
      } else if (c === 'rate_limited' && err instanceof ApiError) {
        auth.rateLimit(err.retryAfter ?? 60);
      } else if (c === 'setup_code') {
        auth.fail('code', t('err.setup_code'));
        codeField?.select();
      } else {
        auth.fail('other', errorText(c));
      }
    }
  }

  const hint = $derived(t('setup.codeHint').split(/(\{cmd\})/));
</script>

<AuthShell>
  <form class="form" onsubmit={submit} novalidate>
    <h1>{t('setup.title')}</h1>
    <p class="lead">{t('setup.lead')}</p>
    <input class="sr-only" type="text" name="username" autocomplete="username" value="sani" readonly tabindex="-1" aria-hidden="true" />

    <label class="label" for="setup-code">{t('setup.code')}</label>
    <input
      id="setup-code"
      class="field mono code"
      type="text"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      maxlength="64"
      bind:this={codeField}
      bind:value={code}
      oninput={() => auth.edited('code', 'other')}
      aria-invalid={auth.error?.field === 'code' || undefined}
      aria-describedby="code-hint"
    />
    {#if auth.error?.field === 'code'}
      <p class="error-text" id="code-hint" role="alert">{auth.error.text}</p>
    {:else}
      <p class="hint" id="code-hint">
        {#each hint as part, i (i)}{#if part === '{cmd}'}<code>docker logs sani</code>{:else}{part}{/if}{/each}
      </p>
    {/if}

    <label class="label second" for="new-password">{t('setup.password')}</label>
    <input
      id="new-password"
      class="field"
      type="password"
      autocomplete="new-password"
      bind:this={passwordField}
      bind:value={password}
      oninput={() => auth.edited('password', 'confirm', 'other')}
      use:capsLock={(on) => (caps = on)}
      aria-invalid={auth.error?.field === 'password' || undefined}
      aria-describedby={caps ? 'password-hint setup-caps' : 'password-hint'}
    />
    {#if auth.error?.field === 'password'}
      <p class="error-text" id="password-hint" role="alert">{auth.error.text}</p>
    {:else}
      <p class="hint" id="password-hint">{t('setup.short')}</p>
    {/if}

    <label class="label second" for="confirm-password">{t('setup.confirm')}</label>
    <input
      id="confirm-password"
      class="field"
      type="password"
      autocomplete="new-password"
      bind:value={confirm}
      oninput={() => auth.edited('confirm', 'other')}
      use:capsLock={(on) => (caps = on)}
      aria-invalid={auth.error?.field === 'confirm' || undefined}
      aria-describedby={caps ? 'setup-caps' : undefined}
    />
    {#if caps}<p class="caps-lock" id="setup-caps" role="status"><Icon name="alert" size={14} />{t('auth.capsLock')}</p>{/if}
    {#if auth.error?.field === 'confirm' || auth.error?.field === 'other'}
      <p class="error-text" role="alert">{auth.error.text}</p>
    {/if}

    <Button type="submit" variant="primary" size="lg" loading={auth.busy} disabled={auth.locked}>{t('setup.submit')}</Button>
  </form>
</AuthShell>

<style>
  .form {
    display: flex;
    flex-direction: column;
    margin-top: 28px;
  }

  h1 {
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .lead {
    margin: 6px 0 24px;
    color: var(--text-2);
    font-size: 13px;
    line-height: 1.6;
  }

  .field {
    height: var(--control-field);
    font-size: var(--input-font-size, 16px);
  }

  .code {
    letter-spacing: 0.04em;
  }

  .hint code {
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    background: var(--surface-2);
    color: var(--text-2);
    font: 12px var(--font-mono);
    white-space: nowrap;
  }

  .second {
    margin-top: 16px;
  }

  .form :global(.btn) {
    margin-top: 20px;
  }
  form :global(.btn) { --control-size: var(--control-field); }
</style>
