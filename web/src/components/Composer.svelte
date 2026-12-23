<script lang="ts">
  import { tick } from 'svelte';
  import { shareText, shareToast } from '../lib/access';
  import { ApiError, type Link, type LinkInput } from '../lib/api';
  import { copyLater } from '../lib/clipboard';
  import { toISO, type Expiry } from '../lib/expiry';
  import { errorText, t } from '../lib/i18n.svelte';
  import { links } from '../lib/links.svelte';
  import { normalizeCount, validMaxClicks } from '../lib/max-clicks';
  import { session } from '../lib/session.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { hostOf, stripScheme } from '../lib/url';
  import AccessBar from './AccessBar.svelte';
  import Button from './Button.svelte';
  import Icon from './Icon.svelte';
  import Segmented from './Segmented.svelte';
  import SlugField, { blocking, type SlugStatus } from './SlugField.svelte';
  import TagPicker from './TagPicker.svelte';

  let {
    reuse = false,
    autofocus = false,
    oncreated,
  }: {
    /** Return an existing plain link for the same URL ("shorten this page"). */
    reuse?: boolean;
    autofocus?: boolean;
    oncreated?: (link: Link, copied: boolean) => void;
  } = $props();

  let url = $state('');
  let slug = $state('');
  let slugStatus = $state<SlugStatus>('idle');
  let title = $state('');
  let tags = $state<number[]>([]);
  let tagBusy = $state(false);
  let expiry = $state<Expiry>({ preset: 'never' });
  let maxClicks = $state('');
  let password = $state('');
  let redirect = $state(302);
  let more = $state(false);
  let busy = $state(false);
  type Field = 'url' | 'slug' | 'other';
  let error = $state<{ field: Field; text: string } | null>(null);
  let note = $state('');
  let pulse = $state(false);
  let input = $state<HTMLInputElement>();

  const prefix = $derived(hostOf(session.origin));

  /** Input that arrived while a link was being created; applied once it is. */
  let queued: ((succeeded: boolean) => void) | null = null;

  /** Called by the page for paste-anywhere, drops and ?url= prefills. */
  export function fill(text: string, how: 'paste' | 'drop' | 'prefill', pageTitle = '') {
    if (busy) {
      queued = (succeeded) => { if (succeeded) fill(text, how, pageTitle); };
      return;
    }
    url = text.trim();
    if (pageTitle) title = pageTitle.trim();
    error = null;
    note = how === 'paste' ? t('composer.pasted') : how === 'drop' ? t('composer.dropped') : '';
    pulse = false;
    requestAnimationFrame(() => (pulse = how !== 'prefill'));
    input?.focus();
    input?.setSelectionRange(url.length, url.length);
  }

  export function focus() {
    input?.focus();
    input?.select();
  }

  /** Shorten a URL with default options, leaving any draft in the form alone. */
  export async function shorten(text: string) {
    if (busy) {
      queued = () => void shorten(text);
      return;
    }
    busy = true;
    let failure: unknown = null;
    try {
      const { link, copied } = await createAndCopy({ url: text.trim(), reuse: reuse || undefined });
      announce(link, copied);
      oncreated?.(link, copied);
    } catch (err) {
      failure = err;
    } finally {
      settle(!failure);
    }
    if (failure) {
      const code = failure instanceof ApiError ? failure.code : 'unknown';
      if (url.trim()) {
        toasts.error(errorText(code));
        return;
      }
      fill(text, 'prefill');
      const field = fieldFor[code] ?? 'other';
      error = { field, text: errorText(code) };
    }
  }

  /** Create a link, copying its share text from inside the current gesture:
   * the clipboard write starts now and receives the URL when it exists. */
  async function createAndCopy(input: LinkInput): Promise<{ link: Link; copied: boolean }> {
    let deliver!: (s: string) => void;
    let fail!: (e: unknown) => void;
    const shortUrl = new Promise<string>((res, rej) => ((deliver = res), (fail = rej)));
    shortUrl.catch(() => {});
    const copied = copyLater(shortUrl);
    try {
      const link = await links.create(input);
      deliver(shareText(link));
      return { link, copied: await copied };
    } catch (err) {
      fail(err);
      throw err;
    }
  }

  function announce(link: Link, copied: boolean) {
    if (link.reused) toasts.success(t('created.existing'), { detail: stripScheme(link.shortUrl) });
    else shareToast(link, copied, true);
  }

  /** Leave the busy state and apply input that waited for it. */
  function settle(succeeded = true) {
    busy = false;
    const next = queued;
    queued = null;
    if (next) void tick().then(() => next(succeeded));
  }

  function reset() {
    url = '';
    slug = '';
    title = '';
    tags = [];
    maxClicks = '';
    password = '';
    note = '';
    expiry = { preset: 'never' };
    redirect = 302;
  }

  const fieldFor: Record<string, Field> = {
    url_required: 'url',
    url_invalid: 'url',
    url_too_long: 'url',
    url_scheme: 'url',
    url_self: 'url',
    slug_taken: 'slug',
    slug_reserved: 'slug',
    slug_invalid: 'slug',
    slug_too_long: 'slug',
    max_clicks_invalid: 'other',
    password_invalid: 'other',
    expires_past: 'other',
    expires_invalid: 'other',
  };

  async function submit(e?: SubmitEvent) {
    e?.preventDefault();
    if (busy || tagBusy) return;
    if (!url.trim()) {
      error = { field: 'url', text: t('err.url_required') };
      input?.focus();
      return;
    }
    if (blocking.includes(slugStatus)) {
      error = { field: 'slug', text: errorText(slugStatus === 'tooLong' ? 'slug_too_long' : `slug_${slugStatus}`) };
      return;
    }
    const limit = normalizeCount(maxClicks);
    if (!validMaxClicks(limit)) {
      error = { field: 'other', text: t('err.max_clicks_invalid') };
      return;
    }

    busy = true;
    error = null;
    let ok = false;
    try {
      const created = await createAndCopy({
        url: url.trim(),
        slug: slug.trim() || undefined,
        title: title.trim() || undefined,
        expiresAt: toISO(expiry) ?? undefined,
        maxClicks: limit ? Number(limit) : undefined,
        password: password || undefined,
        redirect: redirect === 302 ? undefined : redirect,
        reuse: reuse || undefined,
        tags: tags.length ? tags : undefined,
      });
      announce(created.link, created.copied);
      reset();
      ok = true;
      oncreated?.(created.link, created.copied);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'unknown';
      const field = fieldFor[code] ?? 'other';
      error = { field, text: errorText(code) };
    } finally {
      settle(ok);
      await tick();
      input?.focus();
    }
  }
</script>

<form class={['composer', error?.field === 'url' && 'invalid', pulse && 'pulse']} onsubmit={submit} novalidate>
  <fieldset class="form-lock" disabled={busy}>
  <div class="main">
    <Icon name="link" class="lead" />
    <label class="sr-only" for="composer-url">{t('composer.label')}</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input
      bind:this={input}
      bind:value={url}
      id="composer-url"
      class="url"
      type="text"
      inputmode="url"
      placeholder={t('composer.placeholder')}
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      enterkeyhint="go"
      autofocus={autofocus}
      aria-invalid={error?.field === 'url' || undefined}
      aria-describedby={error ? 'composer-error' : note ? 'composer-note' : undefined}
      oninput={() => {
        if (error?.field === 'url') error = null;
        note = '';
      }}
      onanimationend={() => (pulse = false)}
      onkeydown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          input?.blur();
        }
      }}
    />
    <Button class="go creation-action" variant="primary" type="submit" disabled={tagBusy} loading={busy}>
      {t('composer.submit')}<kbd class="go-kbd" aria-hidden="true"><Icon name="enter" size={12} /></kbd>
    </Button>
  </div>

  <div class="options">
    <SlugField
      id="composer-slug"
      bind:value={slug}
      bind:status={slugStatus}
      {prefix}
      placeholder={t('composer.slugAuto')}
      onenter={() => submit()}
    />
    <span class="gap"></span>
    <AccessBar id="composer" bind:expiry bind:maxClicks bind:password />
    <button type="button" class={['opt', (title.trim() || redirect !== 302) && 'set']} aria-expanded={more} aria-controls="composer-more" onclick={() => (more = !more)}>
      {t('composer.more')}
      <Icon name="chevronDown" size={14} class={['chev', more && 'up']} />
    </button>
  </div>

  <TagPicker bind:value={tags} bind:creating={tagBusy} disabled={busy} />
  {#if more}
    <div class="more" id="composer-more">
      <label class="cell grow">
        <span class="k">{t('composer.title')}</span>
        <input class="inline" bind:value={title} placeholder={t('composer.titleAuto')} maxlength="300" />
      </label>
      <span class="cell">
        <span class="k" id="composer-redirect">{t('composer.redirect')}</span>
        <Segmented
          size="lg"
          label={t('composer.redirect')}
          value={redirect}
          onchange={(v) => (redirect = v)}
          options={[
            { value: 302, label: t('redirect.302') },
            { value: 301, label: t('redirect.301') },
          ]}
        />
      </span>
    </div>
  {/if}
  {#if redirect === 301}
  <div class="access-rules"><p>{t('rules.permanent')}</p></div>
  {/if}
  </fieldset>
</form>

{#if error}
  <p class="problem" id="composer-error" role="alert"><Icon name="alert" size={14} />{error.text}</p>
{:else if note}
  <p class="note" id="composer-note">{note}</p>
{/if}

<style>
  .composer {
    border: 0; --hbt: var(--line-2); --hbr: var(--line-2); --hbb: var(--line-2); --hbl: var(--line-2);
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow: var(--hair-shadow), 0 1px 2px rgb(28 27 25 / 0.04);
    transition:
      border-color var(--normal) var(--ease),
      box-shadow var(--normal) var(--ease);
  }

  .composer:focus-within {
    --hbt: var(--accent); --hbr: var(--accent); --hbb: var(--accent); --hbl: var(--accent);
  }

  .composer.invalid {
    --hbt: var(--danger); --hbr: var(--danger); --hbb: var(--danger); --hbl: var(--danger);
  }

  .pulse {
    animation: none;
  }


  .main {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 52px;
    /* The 32px action sits 10px from the end, as from top and bottom. */
    padding: 0 10px 0 16px;
  }

  .main :global(.lead) {
    color: var(--text-3);
  }

  .url {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0; --hbt: transparent; --hbr: transparent; --hbb: transparent; --hbl: transparent;
    background: transparent;
    color: var(--text);
    font-size: 16px;
  }

  .url:focus {
    outline: none;
  }

  .options {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    min-height: 40px;
    padding: 6px 6px 6px 16px;
    border-top: 0; --hbt: var(--line);
    font-size: 13px;
  }

  .gap {
    flex: 1;
  }

  .options :global(.opt) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: var(--control-compact);
    padding: 0 8px;
    border-radius: var(--radius-sm);
    color: var(--text-2);
    font-size: 13px;
    white-space: nowrap;
  }

  .options :global(.opt.set) {
    color: var(--text);
  }

  /* A rule that is on shows at a glance, not only by a darker label. */
  .options :global(.opt.set > .icon:not(.chev)) {
    color: var(--accent);
  }

  .options :global(.opt:hover),
  .options :global(.opt[aria-expanded='true']) {
    background: var(--surface-2);
    color: var(--text);
  }

  .options :global(.k) {
    color: var(--text-3);
  }

  .options :global(.chev) {
    color: var(--text-3);
  }

  .options :global(.chev.up) {
    transform: rotate(180deg);
  }

  .more {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 20px;
    padding: 10px 16px 12px;
    border-top: 0; --hbt: var(--line);
    font-size: 13px;
  }

  .cell {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .grow {
    flex: 1 1 260px;
  }

  .cell .k {
    color: var(--text-3);
    white-space: nowrap;
  }

  .inline {
    font-size: var(--input-font-size, 13px);
    min-width: 0;
    height: var(--control-field);
    min-height: max(var(--control-field), calc(1lh + 8px));
    padding: 0 8px;
    border: 0; --hbt: var(--line-2); --hbr: var(--line-2); --hbb: var(--line-2); --hbl: var(--line-2);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .grow .inline {
    flex: 1;
  }

  .inline:focus,
  .inline:focus-visible {
    outline: none;
    --hbt: var(--accent); --hbr: var(--accent); --hbb: var(--accent); --hbl: var(--accent);
    box-shadow: var(--hair-shadow), 0 0 0 3px color-mix(in oklab, var(--accent) 18%, transparent);
  }

  .problem,
  .note {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 8px 2px 0;
    font-size: 13px;
  }

  .problem {
    color: var(--danger);
  }

  .note {
    color: var(--text-3);
  }

  @media (max-width: 640px) {
    .main :global(.lead) {
      display: none;
    }

    .options {
      padding-left: 14px;
    }

    .gap {
      flex-basis: 100%;
      height: 0;
    }
  }

  @media (max-width: 640px), (pointer: coarse) {
    .main {
      height: 56px;
      padding: 0 8px 0 14px;
    }
  }
</style>
