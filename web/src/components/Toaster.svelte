<script lang="ts">
  import { flip } from 'svelte/animate';
  import { fade, fly } from 'svelte/transition';
  import { prefersReducedMotion } from 'svelte/motion';
  import { t } from '../lib/i18n.svelte';
  import { isMac, mod } from '../lib/keys';
  import { toasts } from '../lib/toast.svelte';
  import Icon from './Icon.svelte';

  /** Where focus was before it entered a toast, to hand it back on close. */
  const returnTo = new Map<number, HTMLElement>();

  function close(id: number, el: HTMLElement) {
    const back = el.contains(document.activeElement) ? returnTo.get(id) : undefined;
    returnTo.delete(id);
    toasts.dismiss(id);
    if (back?.isConnected) back.focus({ preventScroll: true });
  }
</script>

<div class="toaster" role="status" aria-live="polite">
  {#each toasts.items as toast (toast.id)}
    <div
      class={['toast', toast.tone]}
      role="presentation"
      animate:flip={{ duration: prefersReducedMotion.current ? 0 : 180 }}
      in:fly={{ y: 6, duration: prefersReducedMotion.current ? 0 : 180, opacity: 0 }}
      out:fade={{ duration: prefersReducedMotion.current ? 0 : 140 }}
      onpointerenter={() => toasts.pause(toast.id)}
      onpointerleave={() => toasts.resume(toast.id)}
      onfocusin={(e) => {
        const from = e.relatedTarget as HTMLElement | null;
        if (from && !e.currentTarget.contains(from) && !returnTo.has(toast.id)) returnTo.set(toast.id, from);
        toasts.pause(toast.id, 'focus');
      }}
      onfocusout={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) toasts.resume(toast.id, 'focus');
      }}
    >
      {#if toast.tone === 'success'}
        <Icon name="check" class="tone" stroke={2} />
      {:else if toast.tone === 'error'}
        <Icon name="alert" class="tone" />
      {/if}
      <span class="msg">
        {toast.message}
        {#if toast.detail}<span class="detail">{toast.detail}</span>{/if}
      </span>
      {#if toast.action}
        {@const action = toast.action}
        <button
          class="action hit"
          aria-keyshortcuts={action.undo ? (isMac ? 'Meta+Z' : 'Control+Z') : undefined}
          onclick={(e) => {
            close(toast.id, e.currentTarget.parentElement!);
            action.run();
          }}
          >{action.label}{#if action.undo}<kbd class="undo-key" aria-hidden="true">{mod} Z</kbd>{/if}</button
        >
      {/if}
      <button class="dismiss hit" aria-label={t('act.close')} onclick={(e) => close(toast.id, e.currentTarget.parentElement!)}>
        <Icon name="x" size={14} />
      </button>
    </div>
  {/each}
</div>

<style>
  .toaster {
    position: fixed;
    z-index: 50;
    right: 0;
    bottom: max(20px, env(safe-area-inset-bottom));
    left: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 0 16px;
    pointer-events: none;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: 10px;
    /* A shared minimum keeps a stack of toasts in one column. */
    min-width: min(320px, 100%);
    max-width: min(520px, 100%);
    min-height: 40px;
    padding: 6px 6px 6px 14px;
    border-radius: var(--radius-lg);
    background: var(--toast);
    color: var(--on-toast);
    font-size: 13px;
    box-shadow: var(--hair-shadow), var(--shadow-pop);
    pointer-events: auto;
  }

  :global([data-theme='dark']) .toast {
    box-shadow: var(--hair-shadow), 0 0 0 0.5px var(--line-2), var(--shadow-pop);
  }

  .toast :global(.tone) {
    margin-left: -2px;
  }

  .success :global(.tone) {
    color: var(--tone-success);
  }

  .error :global(.tone) {
    color: var(--tone-error);
  }

  .msg {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    padding: 4px 0;
    line-height: 1.4;
  }

  .detail {
    overflow: hidden;
    color: var(--on-toast);
    font-family: var(--font-mono);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .action {
    height: 28px;
    padding: 0 10px;
    border-radius: 6px;
    color: var(--on-toast);
    font-weight: 600;
    background: rgb(255 255 255 / 0.1);
    white-space: nowrap;
  }

  .action:hover {
    background: rgb(255 255 255 / 0.18);
  }

  .undo-key {
    height: 18px;
    margin-left: 8px;
    padding: 0 5px;
    --hbt: transparent; --hbr: transparent; --hbb: transparent; --hbl: transparent;
    background: rgb(255 255 255 / 0.12);
    color: var(--on-toast);
    font-size: 11px;
  }

  @media (hover: none) {
    .undo-key {
      display: none;
    }
  }

  .dismiss {
    display: grid;
    width: 28px;
    height: 28px;
    place-items: center;
    border-radius: 6px;
    color: var(--on-toast);
  }

  .dismiss:hover {
    color: var(--on-toast);
    background: rgb(255 255 255 / 0.08);
  }
</style>
