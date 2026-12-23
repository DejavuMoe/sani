<script lang="ts">
  import { clock } from '../lib/clock.svelte';
  import { customStart, expiryLabel, presetEnd, presets, presetLabel, type Expiry } from '../lib/expiry';
  import { formatDateTime, t } from '../lib/i18n.svelte';
  import AccessPopover from './AccessPopover.svelte';
  import DateEditor from './DateEditor.svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import Menu from './Menu.svelte';
  import MenuItem from './MenuItem.svelte';

  let {
    value = $bindable<Expiry>({ preset: 'never' }),
    triggerClass = 'picker',
    showLabel = true,
    icon,
    id,
  }: { value?: Expiry; triggerClass?: string; showLabel?: boolean; icon?: IconName; id?: string } = $props();

  const custom = $derived('at' in value);
  let host: HTMLSpanElement;
  let pop: AccessPopover;
  let customOpen = $state(false);
  // The editor works on a copy; only Apply writes it back to `value`.
  let draft = $state('');

  /** The moment a preset comes to, so "7 days" needs no counting. */
  const moment = (d: Date | null) => (d && !Number.isNaN(+d) ? formatDateTime(d.toISOString(), clock.now) : undefined);

  function pickCustom() {
    draft = customStart(value);
    pop.show();
  }
</script>

<span class="expiry" bind:this={host}>
  <Menu
    triggerClass={triggerClass}
    label={showLabel ? undefined : `${t('composer.expiry')}: ${expiryLabel(value)}`}
    expanded={customOpen}
    minWidth={176}
  >
    {#snippet button()}
      {#if icon}<Icon name={icon} size={14} />{/if}
      {#if showLabel}<span class="k">{t('composer.expiry')}</span>{/if}
      <span class="v">{expiryLabel(value)}</span>
      {#if !icon}<Icon name="chevronDown" size={14} class="chev" />{/if}
    {/snippet}
    {#snippet children(close)}
      {#each presets as p (p)}
        <MenuItem
          checked={'preset' in value && value.preset === p}
          note={moment(presetEnd(p, clock.now))}
          onclick={() => {
            value = { preset: p };
            close();
          }}>{presetLabel(p)}</MenuItem
        >
      {/each}
      <div class="sep" role="separator"></div>
      <MenuItem
        checked={custom}
        note={'at' in value ? moment(new Date(value.at)) : undefined}
        onclick={() => {
          close();
          pickCustom();
        }}>{t('expiry.custom')}</MenuItem
      >
    {/snippet}
  </Menu>
  <AccessPopover bind:this={pop} bind:open={customOpen} anchor={() => host.querySelector('button')} label={t('expiry.custom').replace('…', '')} popClass="expiry-pop" width={304} align="start">
    {#snippet children(close)}
      <DateEditor value={draft} onchange={at => { value = { at }; close(); }} oncancel={close} {id} />
    {/snippet}
  </AccessPopover>
</span>

<style>
  .expiry {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .sep {
    height: 0.5px;
    margin: 4px 6px;
    background: var(--line);
  }

  .v { max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
