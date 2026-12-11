<script lang="ts">
  import TagManager from './components/TagManager.svelte';
  import LeaveEditorDialog from './components/LeaveEditorDialog.svelte';
  import Button from './components/Button.svelte';
  import CommandPalette from './components/CommandPalette.svelte';
  import ShortcutsDialog from './components/ShortcutsDialog.svelte';
  import Toaster from './components/Toaster.svelte';
  import { t } from './lib/i18n.svelte';
  import { isTyping, modKey } from './lib/keys';
  import { router } from './lib/router.svelte';
  import { session } from './lib/session.svelte';
  import { toasts } from './lib/toast.svelte';
  import { ui } from './lib/ui.svelte';
  import Dashboard from './views/Dashboard.svelte';
  import Login from './views/Login.svelte';
  import NewLink from './views/NewLink.svelte';
  import Settings from './views/Settings.svelte';
  import Setup from './views/Setup.svelte';

  session.boot();

  // The tab names the page, so history and tab lists can tell them apart.
  $effect(() => {
    const page = router.current.name;
    document.title = page === 'settings' ? `${t('settings.title')} · Sani` : page === 'new' ? `${t('new.title')} · Sani` : 'Sani';
  });

  /** Shortcuts that work on every page. */
  function onkeydown(e: KeyboardEvent) {
    if (session.model.kind !== 'ready' || e.defaultPrevented) return;
    const otherDialog = document.querySelector('dialog[open]:not(.palette)');
    if (modKey(e, 'k')) {
      if (otherDialog && !ui.palette) return;
      e.preventDefault();
      ui.palette = !ui.palette;
    } else if (modKey(e, 'z') && !isTyping(e.target) && !otherDialog && !ui.palette) {
      // Text fields keep their own undo; elsewhere ⌘Z takes back the last deletion.
      if (toasts.undo()) e.preventDefault();
    }
  }
</script>

<svelte:window {onkeydown} />

{#if session.state === 'setup'}
  <Setup />
{:else if session.state === 'login'}
  <Login />
{:else if session.state === 'offline'}
  <main class="offline">
    <h1 class="message">{t('err.network')}</h1>
    <Button onclick={() => session.boot()}>{t('act.retry')}</Button>
  </main>
{/if}

{#if session.mounted}
  <!-- Keep drafts in memory while reauthentication hides all private UI. -->
  <div hidden={session.model.kind !== 'ready'} inert={session.model.kind !== 'ready'}>
    {#if router.current.name === 'settings'}
      <Settings />
    {:else if router.current.name === 'new'}
      <NewLink />
    {:else}
      <Dashboard />
    {/if}
    <ShortcutsDialog />
    <CommandPalette />
    <TagManager />
    <LeaveEditorDialog />
    <Toaster />
  </div>
{/if}

<style>
  .offline {
    display: grid;
    min-height: 100dvh;
    place-content: center;
    gap: 14px;
    color: var(--text-2);
    text-align: center;
  }

  .message {
    font-size: inherit;
    font-weight: inherit;
  }
</style>
