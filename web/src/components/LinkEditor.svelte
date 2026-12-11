<script lang="ts">
  import { editor } from '../lib/editor.svelte';
  import { onMount, onDestroy, tick, untrack } from 'svelte';
  import { api, ApiError, type Link, type LinkInput, type TextFormat } from '../lib/api';
  import { fromISO, sameExpiry, toISO, type Expiry } from '../lib/expiry';
  import { errorText, t } from '../lib/i18n.svelte';
  import { mod, modEnter } from '../lib/keys';
  import { links } from '../lib/links.svelte';
  import { generatePassword, validPassword } from '../lib/access';
  import { normalizeCount, validMaxClicks } from '../lib/max-clicks';
  import { Resource } from '../lib/resource.svelte';
  import { session } from '../lib/session.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { hostOf, sameSlug } from '../lib/url';
  import Button from './Button.svelte';
  import ExpiryPicker from './ExpiryPicker.svelte';
  import Segmented from './Segmented.svelte';
  import SlugField, { blocking, type SlugStatus } from './SlugField.svelte';
  import Switch from './Switch.svelte';
  import TagPicker from './TagPicker.svelte';

  let { link }: { link: Link } = $props();

  const isURL = $derived(link.kind === 'url');
  const isText = $derived(link.kind === 'text');

  function initial() {
    return {
      url: link.url,
      text: '',
      format: (link.content?.format ?? 'plain') as TextFormat,
      slug: link.slug,
      title: link.meta === 'manual' || link.meta === 'ok' ? link.title : '',
      expiry: fromISO(link.expiresAt) as Expiry,
      maxClicks: link.maxClicks ? String(link.maxClicks) : '',
      password: link.password ?? '',
      redirect: link.redirect,
      enabled: link.enabled,
      tags: [...link.tags],
    };
  }

  const start = initial();
  let form = $state(initial());
  let slugStatus = $state<SlugStatus>('idle');
  let saving = $state(false);
  let tagBusy = $state(false);
  type Field = 'url' | 'text' | 'slug' | 'maxClicks' | 'password';
  let errors = $state<{ [F in Field | 'other']?: string }>({});
  const fieldId: Record<Field, string> = { url: 'edit-url', text: 'edit-text', slug: 'edit-slug', maxClicks: 'edit-limit', password: 'edit-password' };
  const fieldValue: Record<Field, () => string> = {
    url: () => form.url,
    text: () => form.text,
    slug: () => form.slug,
    maxClicks: () => form.maxClicks,
    password: () => form.password,
  };
  // A message about a field goes as soon as that field is edited.
  for (const field of Object.keys(fieldValue) as Field[]) {
    $effect(() => {
      fieldValue[field]();
      untrack(() => {
        if (errors[field]) errors = { ...errors, [field]: undefined };
      });
    });
  }

  /** Show a problem and put the cursor where it can be fixed. */
  function problem(field: Field | 'other', message: string) {
    errors = { [field]: message };
    if (field !== 'other') void tick().then(() => document.getElementById(`${fieldId[field]}-${link.id}`)?.focus());
  }
  let urlField = $state<HTMLTextAreaElement>();
  /** A text's body as saved; it can't be edited before it arrives. */
  const textResource = new Resource<string>();
  let retryTextAfterLogin = $state(false);
  const loaded = $derived(!isText || textResource.value !== null);

  const prefix = $derived(hostOf(session.origin) + (isURL ? '' : '/p'));
  const renamed = $derived(form.slug.trim() !== '' && !sameSlug(form.slug.trim(), start.slug));

  function patch(): LinkInput {
    const p: LinkInput = {};
    if (isURL && form.url.trim() !== start.url) p.url = form.url.trim();
    if (isText && loaded && form.text !== start.text) p.text = form.text;
    if (isText && form.format !== start.format) p.format = form.format;
    if (form.slug.trim() !== start.slug) p.slug = form.slug.trim();
    if (form.title.trim() !== start.title) p.title = form.title.trim();
    if (!sameExpiry(form.expiry, start.expiry)) p.expiresAt = toISO(form.expiry);
    const limit = normalizeCount(form.maxClicks);
    if (limit !== start.maxClicks) p.maxClicks = limit ? Number(limit) : null;
    if (form.password.trim() !== start.password) p.password = form.password.trim();
    if (isURL && form.redirect !== start.redirect) p.redirect = form.redirect;
    if (form.enabled !== start.enabled) p.enabled = form.enabled;
    if (form.tags.join(',') !== start.tags.join(',')) p.tags = form.tags;
    return p;
  }

  const dirty = $derived(Object.keys(patch()).length > 0);

  function autosize() {
    if (!urlField) return;
    urlField.style.height = 'auto';
    const cap = isText ? innerHeight * 0.5 : Infinity;
    urlField.style.height = `${Math.min(urlField.scrollHeight + 2, cap)}px`;
  }

  async function ready() {
    await tick();
    autosize();
    urlField?.focus();
    if (isURL) urlField?.setSelectionRange(urlField.value.length, urlField.value.length);
  }

  const checkDirty = () => dirty;
  let guardToken: symbol;
  onDestroy(() => {
    textResource.invalidate();
    if (!editor.unregister(guardToken)) return;
    if (links.editingId === link.id) links.editingId = null;
  });
  $effect(() => { const busy = tagBusy; untrack(() => editor.setBusy(guardToken, busy)); });
  $effect(() => { if (!dirty && !saving && !tagBusy) untrack(() => editor.settle()); });
  onMount(() => {
    guardToken = editor.register({ check: checkDirty, save, discard: cancel });
    if (!isText) {
      ready();
      return;
    }
    loadText();
  });
  $effect(() => {
    if (retryTextAfterLogin && !loaded && session.model.kind === 'ready') {
      retryTextAfterLogin = false;
      void loadText();
    }
  });

  async function loadText() {
    const outcome = await textResource.run((signal) => api.linkText(link.id, signal).then((r) => r.text));
    if (outcome.status === 'ready') {
      retryTextAfterLogin = false;
      start.text = outcome.value;
      form.text = outcome.value;
      errors.other = undefined;
      ready();
    } else if (outcome.status === 'failed') {
      const e = outcome.error;
      retryTextAfterLogin = e instanceof ApiError && e.code === 'unauthorized';
      errors = { other: errorText(e instanceof ApiError ? e.code : 'unknown') };
    }
  }

  function cancel() {
    links.editingId = null;
  }

  function discard() {
    editor.unregister(guardToken);
    links.editingId = null;
  }

  async function save(): Promise<boolean> {
    if (saving || tagBusy || !loaded) return false;
    errors = {};
    if (isURL && !form.url.trim()) { problem('url', t('err.url_required')); return false; }
    if (isText && loaded && !form.text.trim()) { problem('text', t('err.text_required')); return false; }
    if (!form.slug.trim()) { problem('slug', t('err.slug_invalid')); return false; }
    if (blocking.includes(slugStatus)) { problem('slug', t(`slug.${slugStatus}` as 'slug.taken')); return false; }
    if (normalizeCount(form.maxClicks) !== start.maxClicks && !validMaxClicks(form.maxClicks)) { problem('maxClicks', t('err.max_clicks_invalid')); return false; }
    if (!validPassword(form.password)) { problem('password', t('err.password_invalid')); return false; }
    const p = patch();
    if (!Object.keys(p).length) { editor.unregister(guardToken); links.editingId = null; return true; }
    saving = true;
    try {
      await links.update(link.id, p, true);
      editor.unregister(guardToken);
      links.editingId = null;
      toasts.success(t('detail.saved'));
      return true;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'unknown';
      const text = errorText(code);
      if (code.startsWith('url_')) problem('url', text);
      else if (code.startsWith('text_')) problem('text', text);
      else if (code.startsWith('slug_')) problem('slug', text);
      else if (code === 'max_clicks_invalid') problem('maxClicks', text);
      else if (code === 'password_invalid') problem('password', text);
      else problem('other', text);
      return false;
    } finally {
      saving = false;
    }
  }

  function onkeydown(e: KeyboardEvent) {
    if (modEnter(e)) {
      e.preventDefault();
      void editor.save();
    } else if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form
  class="editor"
  onsubmit={(e) => {
    e.preventDefault();
    void editor.save();
  }}
  {onkeydown}
  novalidate
>
  <fieldset class="editor-lock" disabled={saving}>
  {#if isURL}
    <div class="cell wide">
      <label class="label" for="edit-url-{link.id}">{t('detail.destination')}</label>
      <textarea
        bind:this={urlField}
        id="edit-url-{link.id}"
        class="field mono url"
        rows="1"
        bind:value={form.url}
        oninput={autosize}
        spellcheck="false"
        autocapitalize="off"
        aria-invalid={!!errors.url || undefined}
        aria-describedby={errors.url ? `edit-url-${link.id}-error` : undefined}
      ></textarea>
      {#if errors.url}<p class="error-text" id="edit-url-{link.id}-error">{errors.url}</p>{/if}
    </div>
  {:else if isText}
    <div class="cell wide">
      <div class="text-head">
        <label class="label" for="edit-text-{link.id}">{t('detail.text')}</label>
        <Segmented
          size="sm"
          label={t('share.format')}
          value={form.format}
          onchange={(v) => (form.format = v)}
          options={[
            { value: 'plain', label: t('format.plain') },
            { value: 'code', label: t('format.code') },
          ]}
        />
      </div>
      <textarea
        bind:this={urlField}
        id="edit-text-{link.id}"
        class={['field', 'body', form.format === 'code' && 'mono']}
        rows="6"
        bind:value={form.text}
        oninput={autosize}
        disabled={!loaded}
        placeholder={loaded ? '' : t('share.loading')}
        spellcheck={form.format === 'plain'}
        aria-invalid={!!errors.text || undefined}
        aria-describedby={errors.text ? `edit-text-${link.id}-error` : undefined}
      ></textarea>
      {#if errors.text}<p class="error-text" id="edit-text-{link.id}-error">{errors.text}</p>{/if}
    </div>
  {/if}

  <div class="cell">
    <label class="label" for="edit-slug-{link.id}">{t('composer.slug')}</label>
    <SlugField
      id="edit-slug-{link.id}"
      variant="boxed"
      bind:value={form.slug}
      bind:status={slugStatus}
      {prefix}
      current={link.slug}
    />
    {#if errors.slug}
      <p class="error-text">{errors.slug}</p>
    {:else if renamed}
      <p class="hint warn">{t('slug.renameWarn')}</p>
    {/if}
  </div>

  <div class="cell">
    <label class="label" for="edit-title-{link.id}">{t('composer.title')}</label>
    <input
      id="edit-title-{link.id}"
      class="field"
      bind:value={form.title}
      placeholder={isURL ? t('composer.titleAuto') : t('share.optional')}
      maxlength="300"
    />
  </div>

  <div class="wide"><TagPicker bind:value={form.tags} bind:creating={tagBusy} disabled={saving || !loaded} framed /></div>

  <div class="cell">
    <span class="label">{t('composer.expiry')}</span>
    <ExpiryPicker bind:value={form.expiry} triggerClass="field picker-field" showLabel={false} />
  </div>

  <div class="cell">
    <label class="label" for="edit-limit-{link.id}">{t('composer.maxClicks')}</label>
    <input
      id="edit-limit-{link.id}"
      class="field tnum"
      bind:value={form.maxClicks}
      inputmode="numeric"
      placeholder={t('composer.noLimit')}
      aria-invalid={!!errors.maxClicks || undefined}
      aria-describedby={errors.maxClicks ? `edit-limit-${link.id}-error` : undefined}
    />
    {#if errors.maxClicks}<p class="error-text" id="edit-limit-{link.id}-error">{errors.maxClicks}</p>{/if}
  </div>

  <div class="cell">
    <label class="label" for="edit-password-{link.id}">{t('access.password')}</label>
    <!-- Empty means no password; the button fills in a fresh code. -->
    <div class="pair">
      <input
        id="edit-password-{link.id}"
        class="field mono"
        bind:value={form.password}
        maxlength="64"
        spellcheck="false"
        autocomplete="off"
        autocapitalize="off"
        placeholder={t('access.noPassword')}
        aria-invalid={!!errors.password || undefined}
        aria-describedby={errors.password ? `edit-password-${link.id}-error` : undefined}
      />
      <Button icon="refresh" onclick={() => (form.password = generatePassword())}>{t('access.generate')}</Button>
    </div>
    {#if errors.password}<p class="error-text" id="edit-password-{link.id}-error">{errors.password}</p>{/if}
  </div>

  {#if isURL}
    <div class="cell">
      <span class="label">{t('composer.redirect')}</span>
      <Segmented
        size="lg"
        label={t('composer.redirect')}
        value={form.redirect === 308 ? 301 : form.redirect === 307 ? 302 : form.redirect}
        onchange={(v) => (form.redirect = v)}
        options={[
          { value: 302, label: t('redirect.302') },
          { value: 301, label: t('redirect.301') },
        ]}
      />
      <p class="hint">{t('redirect.hint')}</p>
    </div>
  {/if}

  <div class="cell switch-row">
    <div class="switch-line">
      <Switch id="edit-enabled-{link.id}" checked={form.enabled} onchange={(v) => (form.enabled = v)} label={t('detail.enabled')} />
      <label class="switch-label" for="edit-enabled-{link.id}">{t('detail.enabled')}</label>
    </div>
  </div>

  <footer class="wide">
    {#if errors.other}<p class="error-text">{errors.other}</p>{/if}
    <span class="spacer"></span>
    <span class="kbd-hint"><kbd>{mod}</kbd><kbd>↵</kbd></span>
    <Button size="sm" variant="ghost" onclick={discard}>{t('act.cancel')}</Button>
    <Button size="sm" variant="primary" type="submit" loading={saving} disabled={!dirty || tagBusy}>{t('act.save')}</Button>
  </footer>
  </fieldset>
</form>

<style>
  .editor-lock { display:contents; }
  .editor {
    --control-size: var(--control-field);
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px 20px;
    padding: 18px 16px 14px;
  }

  .wide {
    grid-column: 1 / -1;
  }

  .url {
    min-height: var(--control-field);
    font-size: var(--input-font-size, 13px);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .text-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 6px;
  }

  .text-head .label {
    margin-bottom: 0;
  }

  .body {
    min-height: 120px;
    font-size: var(--input-font-size, 13px);
    line-height: 1.6;
  }

  .body.mono {
    font-size: var(--input-font-size, 13px);
    tab-size: 4;
    white-space: pre;
    overflow-x: auto;
  }

  .editor :global(.picker-field) {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    text-align: left;
  }

  .editor :global(.picker-field .chev) {
    color: var(--text-3);
  }

  .editor :global(.picker-field[aria-expanded='true']) {
    --hbt: var(--accent); --hbr: var(--accent); --hbb: var(--accent); --hbl: var(--accent);
    box-shadow: var(--hair-shadow), 0 0 0 3px color-mix(in oklab, var(--accent) 18%, transparent);
  }

  .editor :global(.expiry) {
    display: flex;
    width: 100%;
  }

  .editor :global(.expiry > button) {
    flex: 1;
  }

  .warn {
    color: var(--warning);
  }

  /* The switch sits in the same control row as its neighbor, under a
     label-height gap. */
  .switch-row {
    padding-top: calc(13px * 1.5 + 6px);
  }

  .switch-line {
    display: flex;
    align-items: center;
    gap: 10px;
    height: var(--control-field);
  }

  /* Input and action share one height and top edge. */
  .pair {
    display: flex;
    gap: 8px;
  }

  .pair .field {
    flex: 1;
    min-width: 0;
  }

  .pair :global(.btn) {
    min-height: var(--control-field);
  }

  .switch-label {
    font-size: 13px;
    font-weight: 500;
    line-height: 20px;
    cursor: pointer;
  }

  footer {
    --control-size: var(--control-compact);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding-top: 12px;
    border-top: 0; --hbt: var(--line);
  }

  footer .error-text {
    margin: 0;
  }

  .spacer {
    flex: 1;
  }

  .kbd-hint {
    display: inline-flex;
    gap: 3px;
    margin-right: 6px;
  }

  @media (max-width: 640px) {
    .editor {
      /* minmax keeps a long line of code from widening the column. */
      grid-template-columns: minmax(0, 1fr);
      padding: 16px 14px 12px;
    }

    .switch-row {
      padding-top: 0;
    }

    .kbd-hint {
      display: none;
    }
  }
</style>
