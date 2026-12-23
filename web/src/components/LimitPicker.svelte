<script lang="ts">
  import { t } from '../lib/i18n.svelte';
  import { normalizeCount, validMaxClicks } from '../lib/max-clicks';
  import { settled } from '../lib/settled.svelte';
  import AccessPopover from './AccessPopover.svelte';
  import Button from './Button.svelte';
  import Icon from './Icon.svelte';

  let { value = $bindable(''), id }: { value?: string; id: string } = $props();

  /** One click for the usual limits, like the presets in the expiry menu. */
  const common = [1, 10, 100];

  let draft = $state('');
  let input = $state<HTMLInputElement>();
  const problem = settled(() => draft, (v) => !validMaxClicks(v));

  function done(close: () => void) {
    if (!validMaxClicks(draft)) {
      problem.flush();
      input?.focus();
      return;
    }
    value = normalizeCount(draft);
    close();
  }
</script>

<AccessPopover
  label={t('composer.maxClicks')}
  width={256}
  triggerClass={value ? 'opt set' : 'opt'}
  onopen={() => (draft = value)}
>
  {#snippet trigger()}
    <Icon name="gauge" size={14} />
    {value ? t('access.visits', { n: Number(value) }) : t('access.noLimit')}
  {/snippet}
  {#snippet children(close)}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="body"
      role="group"
      onkeydown={(e) => {
        if (e.key === 'Enter' && (e.target as HTMLElement).matches('input')) {
          e.preventDefault();
          done(close);
        }
      }}
    >
      <label class="title" for="{id}-limit">{t('composer.maxClicks')}</label>
      <div class={['field', problem.current && 'invalid']}>
        <input
          bind:this={input}
          id="{id}-limit"
          bind:value={draft}
          inputmode="numeric"
          placeholder={t('access.noLimit')}
          autocomplete="off"
          aria-invalid={problem.current || undefined}
          aria-describedby={problem.current ? `${id}-limit-error` : undefined}
        />
        <span class="unit" aria-hidden="true">{t('access.unit')}</span>
      </div>
      {#if problem.current}<p class="error-text" id="{id}-limit-error">{t('err.max_clicks_invalid')}</p>{/if}
      <div class="common" role="group" aria-label={t('access.common')}>
        {#each common as n (n)}
          <Button size="sm" aria-pressed={value === String(n)} onclick={() => ((value = String(n)), close())}>{t('access.visits', { n })}</Button>
        {/each}
      </div>
      <div class="foot">
        {#if value}<Button size="sm" variant="ghost" onclick={() => ((value = ''), close())}>{t('access.noLimit')}</Button>{/if}
        <span class="gap"></span>
        <Button size="sm" variant="ghost" onclick={close}>{t('act.cancel')}</Button>
        <Button size="sm" variant="primary" onclick={() => done(close)}>{t('access.done')}</Button>
      </div>
    </div>
  {/snippet}
</AccessPopover>

<style>
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
    width: 100%;
    padding: 8px 8px 4px;
    font-size: 13px;
  }

  .title {
    font-weight: 600;
  }

  .field {
    display: flex;
    align-items: center;
    height: var(--control-field);
    padding: 0 10px;
    border-radius: var(--radius);
    background: var(--surface);
    --hbt: var(--line-2); --hbr: var(--line-2); --hbb: var(--line-2); --hbl: var(--line-2);
  }

  .field:focus-within {
    --hbt: var(--accent); --hbr: var(--accent); --hbb: var(--accent); --hbl: var(--accent);
    box-shadow: var(--hair-shadow), 0 0 0 2px var(--accent-line);
  }

  .field.invalid {
    --hbt: var(--danger); --hbr: var(--danger); --hbb: var(--danger); --hbl: var(--danger);
  }

  .field.invalid:focus-within {
    --hbt: var(--danger); --hbr: var(--danger); --hbb: var(--danger); --hbl: var(--danger);
    box-shadow: var(--hair-shadow), 0 0 0 3px color-mix(in oklab, var(--danger) 16%, transparent);
  }

  .field input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: 0;
    outline: none;
    background: transparent;
    font-variant-numeric: tabular-nums;
  }

  .unit {
    color: var(--text-2);
  }

  .error-text {
    margin: 0;
  }

  .common {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
  }

  .common :global(.btn) {
    padding: 0 4px;
    font-variant-numeric: tabular-nums;
  }

  .common :global(.btn[aria-pressed='true']) {
    --hbt: var(--accent-line); --hbr: var(--accent-line); --hbb: var(--accent-line); --hbl: var(--accent-line);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .foot {
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 4px -4px 0;
    padding-top: 8px;
    --hbt: var(--line);
  }

  .gap {
    flex: 1;
  }
</style>
