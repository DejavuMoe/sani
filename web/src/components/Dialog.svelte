<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../lib/i18n.svelte';
  import { session } from '../lib/session.svelte';
  import Icon from './Icon.svelte';

  let {
    open = $bindable(false),
    title,
    width = 440,
    children,
    dismissible = true,
    onclose,
  }: { open?: boolean; title: string; width?: number; children: Snippet; dismissible?: boolean; onclose?: () => void } = $props();

  type DialogLifecycle = 'closed' | 'open' | 'suspended';

  let dialog = $state<HTMLDialogElement>();
  let lifecycle: DialogLifecycle = 'closed';

  $effect(() => {
    if (!dialog) return;
    const ready = session.model.kind === 'ready';
    if (open && ready) {
      if (!dialog.open) dialog.showModal();
      lifecycle = 'open';
    } else if (open && !ready) {
      // Closing a native modal releases Login without discarding its draft.
      lifecycle = 'suspended';
      if (dialog.open) dialog.close();
    } else {
      lifecycle = 'closed';
      if (dialog.open) dialog.close();
    }
  });

  // A selection dragged out of a field and released over the backdrop still
  // clicks the dialog element; only a press that began there dismisses it.
  let fromBackdrop = false;
  $effect(() => {
    const el = dialog;
    if (!el) return;
    const down = (e: PointerEvent) => (fromBackdrop = e.target === el);
    el.addEventListener('pointerdown', down);
    return () => el.removeEventListener('pointerdown', down);
  });
</script>

<dialog
  bind:this={dialog}
  class="dialog"
  style:width="min({width}px, calc(100vw - 32px))"
  aria-label={title}
  onclose={() => {
    if (lifecycle === 'suspended') return;
    lifecycle = 'closed';
    open = false;
    onclose?.();
  }}
  oncancel={(e) => { if (!dismissible) e.preventDefault(); }}
  onclick={(e) => {
    // A click on the backdrop lands on the dialog element itself.
    if (e.target === dialog && fromBackdrop && dismissible) open = false;
    fromBackdrop = false;
  }}
>
  <!-- svelte-ignore a11y_autofocus -->
  <div class="inner" tabindex="-1" autofocus>
    <header>
      <h2>{title}</h2>
      <button class="close dialog-close" disabled={!dismissible} aria-label={t('act.close')} onclick={() => (open = false)}><Icon name="x" /></button>
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  .dialog {
    max-height: calc(100dvh - 48px);
    padding: 0;
    border: 0; --hbt: var(--line); --hbr: var(--line); --hbb: var(--line); --hbl: var(--line);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--hair-shadow), var(--shadow-pop);
    opacity: 1;
    transform: none;
    transition:
      opacity 250ms var(--ease),
      transform 250ms var(--ease),
      overlay 250ms allow-discrete,
      display 250ms allow-discrete;
  }

  .dialog:not([open]) {
    opacity: 0;
    transform: translateY(6px) scale(0.99);
  }

  @starting-style {
    .dialog[open] {
      opacity: 0;
      transform: translateY(6px) scale(0.99);
    }
  }

  .dialog::backdrop {
    background: var(--scrim);
    opacity: 1;
    transition:
      opacity 250ms var(--ease),
      overlay 250ms allow-discrete,
      display 250ms allow-discrete;
  }

  .dialog:not([open])::backdrop {
    opacity: 0;
  }

  @starting-style {
    .dialog[open]::backdrop {
      opacity: 0;
    }
  }

  .inner {
    padding: 18px 20px 20px;
  }

  .inner:focus {
    outline: none;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: -4px -8px 14px 0;
  }

  h2 {
    font-size: 16px;
    font-weight: 600;
  }

  .close {
    display: grid;
    width: 30px;
    height: 30px;
    place-items: center;
    border-radius: var(--radius-sm);
    color: var(--text-3);
  }

  .close:hover {
    background: var(--surface-2);
    color: var(--text);
  }
</style>
