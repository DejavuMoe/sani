<script lang="ts" module>
  export type SlugStatus = 'idle' | 'checking' | 'available' | 'taken' | 'reserved' | 'invalid' | 'tooLong';

  /** Statuses that block saving. */
  export const blocking: SlugStatus[] = ['taken', 'reserved', 'invalid', 'tooLong'];
</script>

<script lang="ts">
  import { api } from '../lib/api';
  import { t } from '../lib/i18n.svelte';
  import { settled } from '../lib/settled.svelte';
  import { sameSlug, slugProblem } from '../lib/url';
  import Icon from './Icon.svelte';

  let {
    value = $bindable(''),
    status = $bindable<SlugStatus>('idle'),
    prefix,
    current = '',
    placeholder = '',
    id,
    variant = 'inline',
    onenter,
  }: {
    value?: string;
    status?: SlugStatus;
    prefix: string;
    /** The link's own slug when editing; it is never reported as taken. */
    current?: string;
    placeholder?: string;
    id?: string;
    variant?: 'inline' | 'boxed';
    onenter?: () => void;
  } = $props();

  $effect(() => {
    const v = value.trim().replace(/^\//, '');
    if (!v || (current && sameSlug(v, current))) {
      status = 'idle';
      return;
    }
    const problem = slugProblem(v);
    if (problem) {
      status = problem;
      return;
    }
    status = 'checking';
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await api.checkSlug(v, ctrl.signal);
        status = r.available
          ? 'available'
          : r.reason === 'slug_reserved'
            ? 'reserved'
            : r.reason === 'slug_taken'
              ? 'taken'
              : r.reason === 'slug_too_long'
                ? 'tooLong'
                : 'invalid';
      } catch {
        if (!ctrl.signal.aborted) status = 'idle';
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  });

  // A shape problem ("abc." on the way to "abc.d") waits for a pause or for
  // focus to leave; saving is still blocked at once through `status`.
  const shape = settled(() => status, (s) => s === 'invalid' || s === 'tooLong');
  const shown = $derived<SlugStatus>((status === 'invalid' || status === 'tooLong') && !shape.current ? 'idle' : status);

  const message = $derived(
    {
      idle: '',
      checking: '',
      available: t('slug.available'),
      taken: t('slug.taken'),
      reserved: t('slug.reserved'),
      invalid: t('slug.invalid'),
      tooLong: t('slug.tooLong'),
    }[shown],
  );

  // The inline field grows with the slug instead of clipping it; wide
  // characters take two columns, and the stylesheet caps it at 32ch.
  const width = $derived.by(() => {
    if (variant !== 'inline') return undefined;
    const cols = [...(value || placeholder)].reduce((n, ch) => n + (/[ᄀ-ᅟ⺀-꓏가-힣豈-﫿＀-｠]/.test(ch) ? 2 : 1), 0);
    return `${Math.max(11, cols + 1)}ch`;
  });
</script>

<span class={['slug', variant, shown !== 'idle' && shown]}>
  <label class="box" for={id}>
    <span class="prefix">{prefix}/</span>
    <input
      {id}
      bind:value
      {placeholder}
      style:width
      spellcheck="false"
      autocomplete="off"
      autocapitalize="off"
      enterkeyhint="go"
      maxlength="128"
      aria-invalid={blocking.includes(shown) || undefined}
      aria-describedby={id ? `${id}-status` : undefined}
      onblur={() => shape.flush()}
      onkeydown={(e) => {
        if (e.isComposing) return;
        // Submitting is the reader asking whether it is fine: say now.
        if (e.key === 'Enter') shape.flush();
        if (e.key === 'Enter' && onenter) {
          e.preventDefault();
          onenter();
        }
      }}
    />
  </label>
  {#if variant === 'inline' || message}
    <span class="status" id={id ? `${id}-status` : undefined} aria-live="polite">
      {#if shown === 'available'}<Icon name="check" size={14} stroke={2} />{:else if blocking.includes(shown)}<Icon
          name="alert"
          size={14}
        />{/if}
      {message}
    </span>
  {/if}
</span>

<style>
  .slug {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .box {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    font-family: var(--font-mono);
    cursor: text;
  }

  .prefix {
    flex: none;
    color: var(--text-3);
    white-space: nowrap;
  }

  input {
    min-width: 0;
    border: 0; --hbt: transparent; --hbr: transparent; --hbb: transparent; --hbl: transparent;
    background: transparent;
    color: var(--text);
    font-family: var(--font-mono);
    text-overflow: ellipsis;
  }

  input:focus {
    outline: none;
  }

  input::placeholder {
    color: var(--text-3);
    font-family: var(--font-sans);
  }

  /* Inline: part of the composer's option row. */
  .inline .box {
    height: var(--control-compact);
    padding: 0 8px;
    margin-left: -8px;
    border-radius: var(--radius);
    font-size: 13px;
    transition: background-color var(--fast) var(--ease);
  }

  .inline .box:hover {
    background: var(--surface-2);
  }

  .inline .box:focus-within {
    background: var(--surface-2);
    box-shadow: var(--hair-shadow), inset 0 0 0 0.5px var(--line-2);
  }

  .inline input {
    width: 11ch;
    max-width: 32ch;
    height: 100%;
    font-size: var(--input-font-size, 13px);
  }

  /* Field: a full text field in forms. */
  .boxed .box {
    /* Not flex: 1. In this column box that collapses the field to its text
       height beside the 36px fields around it. */
    flex: none;
    height: var(--control-field);
    padding: 0 11px;
    border: 0; --hbt: var(--line-2); --hbr: var(--line-2); --hbb: var(--line-2); --hbl: var(--line-2);
    border-radius: var(--radius);
    background: var(--surface);
    font-size: 13px;
    transition:
      border-color var(--fast) var(--ease),
      box-shadow var(--fast) var(--ease);
  }

  .boxed .box:focus-within {
    --hbt: var(--accent); --hbr: var(--accent); --hbb: var(--accent); --hbl: var(--accent);
    box-shadow: var(--hair-shadow), 0 0 0 3px color-mix(in oklab, var(--accent) 18%, transparent);
  }

  .boxed input {
    flex: 1;
    height: 100%;
    font-size: var(--input-font-size, 13px);
  }

  .boxed {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }

  .taken .box,
  .reserved .box,
  .invalid .box,
  .tooLong .box {
    box-shadow: var(--hair-shadow), inset 0 0 0 0.5px color-mix(in oklab, var(--danger) 55%, transparent);
  }

  .boxed.taken .box,
  .boxed.reserved .box,
  .boxed.invalid .box,
  .boxed.tooLong .box {
    --hbt: var(--danger); --hbr: var(--danger); --hbb: var(--danger); --hbl: var(--danger);
    box-shadow: var(--hair-shadow);
  }

  .status {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--text-3);
    font-size: 12px;
    white-space: nowrap;
  }


  /* --success is 4.39:1 on --surface in the light theme, under AA for text,
     so the words take --text-2 and the check keeps the color. */
  .available .status {
    color: var(--text-2);
  }

  .available .status :global(.icon) {
    color: var(--success);
  }

  .taken .status,
  .reserved .status,
  .invalid .status,
  .tooLong .status {
    color: var(--danger);
  }
</style>
