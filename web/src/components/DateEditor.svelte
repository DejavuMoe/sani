<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { clock } from '../lib/clock.svelte';
  import { formatUntil, i18n, t } from '../lib/i18n.svelte';
  import { normalizeDate, normalizeTime, toLocalInput, validLocalExpiry } from '../lib/expiry';
  import { settled } from '../lib/settled.svelte';
  import Button from './Button.svelte';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import MenuItem from './MenuItem.svelte';

  const generatedId = $props.id();
  let { value, onchange, oncancel, id = generatedId }: { value: string; onchange: (value: string) => void; oncancel: () => void; id?: string } = $props();
  let date = $state(untrack(() => value.slice(0, 10)));
  let time = $state(untrack(() => value.slice(11, 16)));
  let timeEntry: HTMLDivElement;
  const pad = (n: number) => String(n).padStart(2, '0');
  const selected = $derived([24, 60].map((limit, i) => {
    const part = normalizeTime(time).split(':')[i] ?? '';
    return /^\d{2}$/.test(part) && Number(part) < limit ? Number(part) : null;
  }));

  function chooseTime(column: number, n: number) {
    const next = selected.map(value => value ?? 0);
    next[column] = n;
    time = next.map(pad).join(':');
  }

  $effect(() => {
    const menu = timeEntry.querySelector('[popover]')!;
    let frame: number;
    const reveal = (e: Event) => {
      if ((e as ToggleEvent).newState !== 'open') return;
      frame = requestAnimationFrame(() => {
        for (const list of menu.querySelectorAll<HTMLElement>('.time-options')) {
          const checked = list.querySelector<HTMLElement>('[aria-checked="true"]');
          if (checked) list.scrollTop += checked.getBoundingClientRect().top - list.getBoundingClientRect().top - (list.clientHeight - checked.offsetHeight) / 2;
        }
      });
    };
    menu.addEventListener('toggle', reveal);
    return () => { menu.removeEventListener('toggle', reveal); cancelAnimationFrame(frame); };
  });

  let lastTimeItem: HTMLElement | null = null;

  function timeKeys(e: KeyboardEvent) {
    if (e.key === 'Tab' && !e.shiftKey) {
      const done = timeEntry.querySelector<HTMLElement>('.time-done [role="menuitem"]');
      if (done) {
        if (document.activeElement instanceof HTMLElement && timeEntry.querySelector('.time-columns')?.contains(document.activeElement)) {
          lastTimeItem = document.activeElement;
        }
        e.preventDefault(); e.stopPropagation(); done.focus(); return;
      }
    }
    const column = (e.target as HTMLElement).closest('[data-time-column]');
    if (!column) return;
    const options = [...column.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    const current = options.indexOf(document.activeElement as HTMLElement);
    let target: HTMLElement | null | undefined;
    if (e.key === 'ArrowDown') target = options[(current + 1) % options.length];
    if (e.key === 'ArrowUp') target = options[(current - 1 + options.length) % options.length];
    if (e.key === 'Home') target = options[0];
    if (e.key === 'End') target = options[options.length - 1];
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const sibling = column.parentElement!.querySelector(`[data-time-column="${e.key === 'ArrowLeft' ? 0 : 1}"]`)!;
      target = sibling.querySelector<HTMLElement>('[aria-checked="true"]') ?? sibling.querySelector<HTMLElement>('[role="menuitemradio"]');
    }
    if (current < 0 && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) target = column.querySelector<HTMLElement>('[aria-checked="true"]') ?? options[0];
    if (target) { lastTimeItem = target; e.preventDefault(); e.stopPropagation(); target.focus(); }
  }

  function doneKeys(e: KeyboardEvent) {
    if ((e.key === 'Tab' && e.shiftKey) || e.key === 'ArrowUp') {
      const target =
        (lastTimeItem?.isConnected ? lastTimeItem : null) ??
        timeEntry.querySelector<HTMLElement>('.time-columns [aria-checked="true"]') ??
        timeEntry.querySelector<HTMLElement>('.time-columns [role="menuitemradio"]');
      if (target) { e.preventDefault(); e.stopPropagation(); target.focus(); }
    }
  }

  /* The calendar: six weeks in every month, so its buttons and the fields
   * below never move. Days are "YYYY-MM-DD" keys, which sort as dates; noon
   * keeps day arithmetic clear of daylight-saving changes. */
  const keyOf = (d: Date) => toLocalInput(d).slice(0, 10);
  const monthOf = (key: string) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1);
  const today = $derived(keyOf(new Date(clock.now)));
  const chosen = $derived(normalizeDate(date));
  let month = $state(untrack(() => monthOf(value)));
  let cursor = $state<string | null>(null);
  let grid: HTMLDivElement;
  let nextButton = $state<HTMLButtonElement>();
  const atStart = $derived(+month <= +monthOf(today));
  const cells = $derived(Array.from({ length: 42 }, (_, i) => {
    const d = new Date(month.getFullYear(), month.getMonth(), 1 - ((month.getDay() + 6) % 7) + i, 12);
    return { key: keyOf(d), n: d.getDate(), outside: d.getMonth() !== month.getMonth(), label: d.toLocaleDateString(i18n.locale, { dateStyle: 'long' }) };
  }));
  // One Tab stop for the whole grid; arrow keys move within it.
  const tabStop = $derived.by(() => {
    const open = cells.filter((c) => c.key >= today);
    return (open.find((c) => c.key === cursor) ?? open.find((c) => c.key === chosen) ?? open.find((c) => !c.outside) ?? open[0])?.key;
  });

  function move(n: number) {
    month = new Date(month.getFullYear(), month.getMonth() + n, 1);
    // The previous-month button is about to be disabled; don't drop focus with it.
    if (atStart && n < 0) nextButton?.focus();
  }

  async function focusDay(key: string) {
    cursor = key;
    month = monthOf(key);
    await tick();
    grid?.querySelector<HTMLElement>(`[data-day="${key}"]`)?.focus();
  }

  function pick(key: string) {
    date = key;
    void focusDay(key);
  }

  /** The calendar follows a typed date as soon as it reads as one. */
  function follow(e: Event) {
    const key = normalizeDate((e.currentTarget as HTMLInputElement).value);
    if (!validLocalExpiry(`${key}T12:00`, -Infinity)) return;
    cursor = null;
    month = monthOf(key < today ? today : key);
  }

  function gridKeys(e: KeyboardEvent) {
    const from = (e.target as HTMLElement).dataset.day;
    if (!from || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') {
      // Space only picks the day; Enter also applies it, as in the fields.
      date = cursor = from;
      applyOnEnter(e);
      return;
    }
    const [y, m, d] = from.split('-').map(Number);
    const weekday = (new Date(y, m - 1, d, 12).getDay() + 6) % 7;
    const days: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    const months: Record<string, number> = { PageUp: e.shiftKey ? -12 : -1, PageDown: e.shiftKey ? 12 : 1 };
    let to: Date;
    if (e.key in days) to = new Date(y, m - 1, d + days[e.key], 12);
    else if (e.key in months) {
      const n = m - 1 + months[e.key];
      to = new Date(y, n, Math.min(d, new Date(y, n + 1, 0).getDate()), 12);
    } else return;
    e.preventDefault(); e.stopPropagation();
    const key = keyOf(to);
    void focusDay(key < today ? today : key);
  }

  const candidate = $derived(`${normalizeDate(date)}T${normalizeTime(time)}`);
  const valid = $derived(validLocalExpiry(candidate, clock.now));
  // Apply is disabled at once; the message waits for a pause or for focus to leave.
  const problem = settled(() => candidate, (c) => !validLocalExpiry(c, clock.now));
  /** Show what was understood: "2026/1/5" becomes "2026-01-05" on leaving the field. */
  function tidy() {
    // The popover can close around a focused field, blurring it in the middle
    // of an update where state must not change; a microtask later it may.
    queueMicrotask(() => {
      const day = normalizeDate(date), hm = normalizeTime(time);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day !== date) date = day;
      if (/^\d{2}:\d{2}$/.test(hm) && hm !== time) time = hm;
    });
    problem.flush();
  }
  const past = $derived(!valid && validLocalExpiry(candidate, -Infinity));
  /** The offset on that day, which daylight saving can change. */
  const zone = $derived(
    new Intl.DateTimeFormat(i18n.locale, { timeZoneName: 'shortOffset' })
      .formatToParts(valid ? new Date(candidate) : new Date(clock.now))
      .find((part) => part.type === 'timeZoneName')?.value ?? '',
  );
  function apply() {
    if (validLocalExpiry(candidate, Date.now())) onchange(candidate);
  }
  function applyOnEnter(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    e.preventDefault(); e.stopPropagation();
    // Enter that cannot apply explains why at once instead of after a pause.
    problem.flush();
    apply();
  }
</script>

<div class="date-editor">
  <div class="calendar-head"><Button size="sm" icon="chevronLeft" aria-label={t('calendar.previous')} disabled={atStart} onclick={() => move(-1)} /><span aria-live="polite">{month.toLocaleDateString(i18n.lang === 'zh' ? 'zh-CN' : 'en', { year: 'numeric', month: 'long' })}</span><Button bind:el={nextButton} size="sm" icon="chevronRight" aria-label={t('calendar.next')} onclick={() => move(1)} /></div>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="calendar" role="group" aria-label={t('calendar.choose')} bind:this={grid} onkeydown={gridKeys}>
    {#each (i18n.lang === 'zh' ? ['一', '二', '三', '四', '五', '六', '日'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S']) as day}<span aria-hidden="true">{day}</span>{/each}
    {#each cells as cell}
      <button
        type="button"
        class={[cell.outside && 'outside']}
        data-day={cell.key}
        data-autofocus={cell.key === tabStop || undefined}
        tabindex={cell.key === tabStop ? 0 : -1}
        disabled={cell.key < today}
        aria-label={cell.label}
        aria-pressed={cell.key === chosen}
        aria-current={cell.key === today ? 'date' : undefined}
        onclick={() => pick(cell.key)}>{cell.n}</button>
    {/each}
  </div>
  <div class="date-fields">
    <div class="input"><label for="{id}-date">{t('calendar.date')}</label><input id="{id}-date" class="field" placeholder="YYYY-MM-DD" inputmode="numeric" autocomplete="off" bind:value={date} oninput={follow} onkeydown={applyOnEnter} onblur={tidy} aria-invalid={problem.current || undefined} aria-describedby="{id}-note" /></div>
    <div class="input"><label for="{id}-time">{t('calendar.time')}</label><div class="time-entry" bind:this={timeEntry}>
      <input id="{id}-time" class="field" placeholder="HH:mm" inputmode="numeric" autocomplete="off" bind:value={time} onkeydown={applyOnEnter} onblur={tidy} aria-invalid={problem.current || undefined} aria-describedby="{id}-note" />
      <Menu triggerClass="time-trigger" label={t('calendar.chooseTime')} minWidth={224} align="end">
        {#snippet button()}<Icon name="clock" size={14} />{/snippet}
        {#snippet children(close)}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="time-columns" onkeydown={timeKeys}>
            {#each [24, 60] as count, column}
              <div data-time-column={column}>
                <div class="time-column-label" aria-hidden="true">{t(column === 0 ? 'calendar.hours' : 'calendar.minutes')}</div>
                <!-- Scroll regions remain keyboard reachable even when their menu items have tabindex=-1. -->
                <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
                <div class="time-options" role="group" aria-label={t(column === 0 ? 'calendar.hours' : 'calendar.minutes')} tabindex="0">
                  {#each Array(count) as _, n}<MenuItem checked={selected[column] === n} onclick={() => chooseTime(column, n)}>{pad(n)}</MenuItem>{/each}
                </div>
              </div>
            {/each}
          </div>
          <div class="sep" role="separator"></div>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="time-done" onkeydown={doneKeys}><MenuItem onclick={close}>{t('calendar.done')}</MenuItem></div>
        {/snippet}
      </Menu>
    </div></div>
  </div>
  <!-- One line, whatever it says: the buttons below must not move under a press. -->
  {#if problem.current}
    <p id="{id}-note" class="error-text" role="alert">{t(past ? 'calendar.past' : 'calendar.invalid')}</p>
  {:else}
    <p id="{id}-note" class="hint">{valid ? t('calendar.summary', { when: formatUntil(+new Date(candidate), clock.now), zone }) : t('calendar.zone', { zone })}</p>
  {/if}
  <div class="foot"><Button size="sm" variant="ghost" onclick={oncancel}>{t('act.cancel')}</Button><Button size="sm" variant="primary" disabled={!valid} onclick={apply}>{t('calendar.apply')}</Button></div>
</div>

<style>
  /* Same insets and footer as the limit and password popovers beside it. */
  .date-editor { display: grid; grid-template-columns: minmax(0,1fr); gap: 8px; min-width: 0; width: 100%; padding: 8px 8px 4px; }
  .date-fields { display: grid; grid-template-columns: minmax(0,1fr) 112px; gap: 8px; }
  .input { display: grid; gap: 7px; min-width: 0; }
  label { font-size: 13px; color: var(--text-2); }
  .field { width: 100%; min-width: 0; }
  .hint, .error-text { margin: 0; font-variant-numeric: tabular-nums; }
  .calendar-head { display: flex; justify-content: space-between; align-items: center; font-size: 12px; }
  .calendar { display: grid; grid-template-columns: repeat(7,1fr); gap: 2px; }
  .calendar > span { text-align: center; font-size: 12px; color: var(--text-3); padding: 5px 0; }
  .calendar button { position: relative; height: 32px; border-radius: var(--radius-xs); font-size: 12px; font-variant-numeric: tabular-nums; }
  .calendar button:hover:not(:disabled, [aria-pressed='true']) { background: var(--surface-2); }
  :global([data-theme='dark']) .calendar button:hover:not(:disabled, [aria-pressed='true']) { background: var(--surface-3); }
  .calendar button:focus-visible { outline-offset: -2px; }
  .calendar .outside { color: var(--text-2); }
  .calendar button:disabled { color: var(--text-4); cursor: default; }
  .calendar button[aria-current='date']::after { content: ''; position: absolute; left: 50%; bottom: 4px; width: 4px; height: 4px; border-radius: 50%; background: var(--accent); transform: translateX(-50%); }
  .calendar button[aria-pressed='true'] { background: var(--accent-soft); color: var(--accent); box-shadow: var(--hair-shadow), inset 0 0 0 0.5px var(--accent-line); }
  .foot { display: flex; align-items: center; justify-content: flex-end; gap: 4px; margin: 4px -4px 0; padding-top: 8px; --hbt: var(--line); }
  .time-entry { position: relative; min-width: 0; }
  .time-entry > input { padding-right: 34px; font-variant-numeric: tabular-nums; }
  .time-entry :global(.time-trigger) { position: absolute; right: 2px; top: 2px; bottom: 2px; width: 28px; display: grid; place-items: center; color: var(--text-2); border-radius: var(--radius-sm); }
  .time-entry :global(.time-trigger:hover), .time-entry :global(.time-trigger[aria-expanded='true']) { background: var(--surface-2); color: var(--text); }
  .time-entry :global(.time-trigger:focus-visible) { outline: 2px solid var(--accent); outline-offset: -2px; }
  .time-entry :global(.menu) { width: 224px; }
  /* In dark both layers are surface-2; a stronger edge keeps the menu apart from the popover under it. */
  :global([data-theme='dark']) .time-entry :global([popover].menu) { --hbt: var(--line-3); --hbr: var(--line-3); --hbb: var(--line-3); --hbl: var(--line-3); }
  .time-columns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 4px; }
  .time-column-label { padding: 4px 8px 8px; color: var(--text-2); font-size: 12px; }
  .time-options { height: 180px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--line-3) transparent; }
  .time-options :global(.item) { font-variant-numeric: tabular-nums; }
  .sep { height: 0.5px; margin: 4px 6px; background: var(--line); }

  @media (max-width: 640px), (pointer: coarse) {
    .date-fields { grid-template-columns: minmax(0, 1fr) 124px; }
    .time-entry > input { padding-right: 40px; }
    .time-entry :global(.time-trigger) { width: 36px; }
    .time-entry :global(.time-trigger)::after {
      content: '';
      position: absolute;
      left: 50%;
      top: 50%;
      width: max(100%, 44px);
      height: max(100%, 44px);
      transform: translate(-50%, -50%);
    }
    .calendar button { height: 38px; }
  }
</style>
