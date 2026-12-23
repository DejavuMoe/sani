<script lang="ts">
  import { tooltip } from '../lib/tooltip';
  import { onDestroy, tick } from 'svelte';
  import { shareText, shareToast } from '../lib/access';
  import { ApiError, cancelFileUpload, type UploadResume, type FileFields, type Link, type TextFormat } from '../lib/api';
  import { copyLater } from '../lib/clipboard';
  import { toISO, type Expiry } from '../lib/expiry';
  import { errorText, i18n, t } from '../lib/i18n.svelte';
  import { mod, modEnter } from '../lib/keys';
  import { links } from '../lib/links.svelte';
  import { normalizeCount, validMaxClicks } from '../lib/max-clicks';
  import { session } from '../lib/session.svelte';
  import {
    canRetryUpload,
    clearShareError,
    failShare,
    isShareBusy,
    isUploadResumable,
    resetShareState,
    shareError,
    startFileUpload,
    startTextSubmit,
    updateUploadProgress,
    type ShareField,
    type ShareState,
  } from '../lib/share-state';
  import { byteLength, formatSize } from '../lib/size';
  import { toasts } from '../lib/toast.svelte';
  import { hostOf } from '../lib/url';
  import AccessBar from './AccessBar.svelte';
  import Button from './Button.svelte';
  import Icon from './Icon.svelte';
  import Segmented from './Segmented.svelte';
  import SlugField, { blocking, type SlugStatus } from './SlugField.svelte';
  import TagPicker from './TagPicker.svelte';

  let { mode }: { mode: 'text' | 'file' } = $props();

  let text = $state('');
  let format = $state<TextFormat>('plain');
  let file = $state<File | null>(null);
  let slug = $state('');
  let slugStatus = $state<SlugStatus>('idle');
  let title = $state('');
  let tags = $state<number[]>([]);
  let tagBusy = $state(false);
  let expiry = $state<Expiry>({ preset: 'never' });
  let maxClicks = $state('');
  let password = $state('');
  let more = $state(false);
  let phase = $state<ShareState>(resetShareState());
  let dragging = $state(false);
  let note = $state('');
  let area = $state<HTMLTextAreaElement>();
  let picker = $state<HTMLInputElement>();
  let chooser = $state<HTMLButtonElement>();
  let resume: UploadResume = { offset: 0 };
  let lastFileDraft = '';
  let savedFileOptions: FileFields | null = null;
  onDestroy(() => {
    if (phase.kind === 'uploading') phase.controller.abort();
    void cancelFileUpload(resume);
  });

  const id = $derived(`share-${mode}`);
  const prefix = $derived(hostOf(session.origin) + '/p');
  const maxText = $derived(session.config?.maxTextSize ?? 1 << 20);
  const maxFile = $derived(session.config?.maxFileSize ?? 99_000_000);
  const filesOn = $derived(!!session.config?.filesUrl);
  const bytes = $derived(mode === 'text' ? byteLength(text) : 0);
  const busy = $derived(isShareBusy(phase));
  const error = $derived(shareError(phase));
  const resumable = $derived(isUploadResumable(phase));
  const pct = $derived(phase.kind === 'uploading' ? Math.round(phase.progress * 100) : 0);

  /** Input that arrived during a submission; applied once it succeeds. */
  let queued: (() => void) | null = null;

  /** Called by the page for text pasted outside any field. */
  export async function fillText(s: string) {
    if (busy) {
      queued = () => void fillText(s);
      return;
    }
    text = s;
    phase = resetShareState();
    note = t('share.pasted', { keys: `${mod} ↵` });
    await tick();
    autosize();
    area?.focus();
    area?.setSelectionRange(0, 0);
    area?.scrollTo({ top: 0 });
  }

  /** Called by the page for files dropped or pasted anywhere. */
  export function fillFile(f: File) {
    if (busy) {
      queued = () => fillFile(f);
      return;
    }
    void cancelFileUpload(resume);
    resume = { offset: 0 };
    lastFileDraft = '';
    savedFileOptions = null;
    file = f;
    phase = resetShareState();
    note = t('share.dropped');
  }

  export function focus() {
    if (mode === 'text') area?.focus();
    else chooser?.focus();
  }

  /** Open the file chooser, as asked for from the command palette. */
  export function choose() {
    chooser?.focus();
    if (!busy && filesOn) picker?.click();
  }

  function autosize() {
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight + 2, innerHeight * 0.6)}px`;
  }

  function reset() {
    text = '';
    phase = resetShareState();
    lastFileDraft = '';
    savedFileOptions = null;
    file = null;
    slug = '';
    title = '';
    tags = [];
    maxClicks = '';
    password = '';
    note = '';
    expiry = { preset: 'never' };
    tick().then(autosize);
  }

  const fieldFor: Record<string, ShareField> = {
    text_required: 'main',
    text_too_large: 'main',
    file_required: 'main',
    file_too_large: 'main',
    files_disabled: 'main',
    upload_invalid: 'main',
    slug_taken: 'slug',
    slug_reserved: 'slug',
    slug_invalid: 'slug',
    slug_too_long: 'slug',
    max_clicks_invalid: 'other',
    password_invalid: 'other',
  };

  function fail(code: string, canResume = false) {
    const field = fieldFor[code] ?? 'other';
    note = '';
    phase = failShare(field, errorText(code), canResume);
  }

  /** A problem the server would report, found before sending anything. */
  function problem(): string | null {
    if (mode === 'text') {
      if (!text.trim()) return 'text_required';
      if (bytes > maxText) return 'text_too_large';
    } else {
      if (!filesOn) return 'files_disabled';
      if (!file || file.size === 0) return 'file_required';
      if (file.size > maxFile) return 'file_too_large';
    }
    if (blocking.includes(slugStatus)) return slugStatus === 'tooLong' ? 'slug_too_long' : `slug_${slugStatus}`;
    if (!validMaxClicks(maxClicks)) return 'max_clicks_invalid';
    return null;
  }

  async function submit(e?: SubmitEvent) {
    e?.preventDefault();
    if (busy || tagBusy) return;
    const p = problem();
    if (p) {
      fail(p);
      if (fieldFor[p] === 'main') focus();
      return;
    }

    // As in the link composer, the clipboard write starts during the gesture.
    let deliver!: (s: string) => void;
    let reject!: (e: unknown) => void;
    const shortUrl = new Promise<string>((res, rej) => ((deliver = res), (reject = rej)));
    shortUrl.catch(() => {});
    const copied = copyLater(shortUrl);

    const options = {
      tags,
      slug: slug.trim() || undefined,
      title: title.trim() || undefined,
      expiresAt: toISO(expiry) ?? undefined,
      maxClicks: normalizeCount(maxClicks) ? Number(normalizeCount(maxClicks)) : undefined,
      password: password || undefined,
    };
    let link: Link;
    try {
      if (mode === 'text') {
        phase = startTextSubmit(phase);
        link = await links.createText({ ...options, text, format });
      } else {
        const controller = new AbortController();
        phase = startFileUpload(phase, resume.offset / file!.size, controller);
        const draft = JSON.stringify({ tags, slug, title, expiry, maxClicks, password });
        // Only a continuing chunk session is bound to the earlier deadline.
        if (!resume.id || draft !== lastFileDraft) { savedFileOptions = options; lastFileDraft = draft; }
        link = await links.createFile(
          file!,
          savedFileOptions ?? options,
          (sent, total) => (phase = updateUploadProgress(phase, sent / total)),
          controller.signal,
          resume,
          session.config?.uploadChunkSize,
        );
      }
    } catch (err) {
      reject(err);
      // Input that waited would overwrite what still needs fixing.
      queued = null;
      if (err instanceof DOMException && err.name === 'AbortError') {
        phase = resetShareState();
        toasts.show(t('share.canceled'));
      } else {
        fail(err instanceof ApiError ? err.code : 'unknown', mode === 'file' && canRetryUpload(err, resume.id));
      }
      return;
    }
    deliver(shareText(link));
    reset();
    const next = queued;
    queued = null;
    next?.();
    shareToast(link, await copied, true);
  }

  function onTextKey(e: KeyboardEvent) {
    if (modEnter(e)) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      area?.blur();
    }
  }

  function hasFiles(e: DragEvent) {
    return e.dataTransfer?.types.includes('Files') ?? false;
  }
</script>

<form
  class={['composer', mode, error?.field === 'main' && 'invalid', dragging && 'dragging']}
  onsubmit={submit}
  novalidate
>
  <fieldset class="form-lock" disabled={busy}>
  {#if mode === 'text'}
    <label class="sr-only" for="{id}-body">{t('share.textLabel')}</label>
    <textarea
      bind:this={area}
      bind:value={text}
      id="{id}-body"
      class={['body', format === 'code' && 'mono']}
      rows="5"
      placeholder={t('share.textPlaceholder')}
      spellcheck={format === 'plain'}
      autocapitalize="off"
      aria-invalid={error?.field === 'main' || undefined}
      aria-describedby={error ? `${id}-error` : note ? `${id}-note` : undefined}
      oninput={() => {
        autosize();
        phase = clearShareError(phase, 'main');
        note = '';
      }}
      onkeydown={onTextKey}
    ></textarea>
  {:else}
    <div
      class="drop"
      role="group"
      aria-label={t('create.file')}
      ondragenter={(e) => hasFiles(e) && (dragging = true)}
      ondragover={(e) => {
        if (!hasFiles(e) || !filesOn) return;
        e.preventDefault();
        dragging = true;
      }}
      ondragleave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) dragging = false;
      }}
      ondrop={(e) => {
        dragging = false;
        const f = e.dataTransfer?.files[0];
        if (!f || !filesOn) return;
        e.preventDefault();
        e.stopPropagation();
        fillFile(f);
      }}
    >
      {#if !filesOn}
        <p class="off"><Icon name="lock" size={16} />{t('share.fileDisabled')} <a href={i18n.lang === 'zh' ? 'https://sani.zsh.moe/guide/deploy#files-domain' : 'https://sani.zsh.moe/en/guide/deploy#files-domain'} target="_blank" rel="noopener">{t('share.configGuide')}</a></p>
      {:else if file}
        <div class="picked">
          <span class="ficon"><Icon name="file" size={18} /></span>
          <span class="finfo">
            <span class="fname">{file.name}</span>
            <span class="fmeta"><span>{formatSize(file.size)}</span>{#if file.type}<span>{file.type}</span>{/if}</span>
          </span>
          {#if phase.kind !== 'uploading'}
            <button
              type="button"
              class="x"
              aria-label={t('share.fileRemove')}
              use:tooltip={t('share.fileRemove')}
              disabled={busy}
              onclick={() => {
                void cancelFileUpload(resume);
                resume = { offset: 0 };
                phase = resetShareState();
                file = null;
                note = '';
                tick().then(() => chooser?.focus());
              }}
            >
              <Icon name="x" />
            </button>
          {/if}
        </div>
        {#if phase.kind === 'uploading'}
          <div
            class="progress"
            role="progressbar"
            aria-label={t('share.uploading', { pct })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <span style:width="{pct}%"></span>
          </div>
        {/if}
      {:else}
        <div class="empty">
          <Icon name="upload" size={18} />
          <span>
            {t('share.fileDrop')}
            <button bind:this={chooser} type="button" class="choose" onclick={() => picker?.click()}>{t('share.fileChoose')}</button>
          </span>
          <span class="limit">{t('share.fileLimit', { max: `${+(maxFile / 1_000_000).toFixed(3)} MB` })}</span>
        </div>
      {/if}
      <input
        bind:this={picker}
        type="file"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        onchange={(e) => {
          const f = e.currentTarget.files?.[0];
          if (f) fillFile(f);
          e.currentTarget.value = '';
        }}
      />
    </div>
  {/if}

  <div class="options">
    {#if mode === 'text'}
      <Segmented
        size="sm"
        label={t('share.format')}
        value={format}
        onchange={(v) => (format = v)}
        options={[
          { value: 'plain', label: t('format.plain') },
          { value: 'code', label: t('format.code') },
        ]}
      />
    {/if}
    <SlugField
      id="{id}-slug"
      bind:value={slug}
      bind:status={slugStatus}
      {prefix}
      placeholder={t('composer.slugAuto')}
      onenter={() => submit()}
    />
    <span class="gap"></span>
    {#if mode === 'text' && text}
      <span class={['count', bytes > maxText && 'over']}>{formatSize(bytes)} / {formatSize(maxText)}</span>
    {/if}
    <AccessBar {id} bind:expiry bind:maxClicks bind:password />
    <button type="button" class={['opt', title.trim() && 'set']} aria-expanded={more} aria-controls="{id}-more" onclick={() => (more = !more)}>
      {t('composer.more')}
      <Icon name="chevronDown" size={14} class={['chev', more && 'up']} />
    </button>
    <Button class="go creation-action" variant="primary" type="submit" disabled={busy || tagBusy || (mode === 'file' && !filesOn)} loading={phase.kind === 'submittingText'} aria-busy={busy || undefined}>
      {phase.kind === 'uploading' ? t('share.uploading', { pct }) : t(resumable ? 'share.retry' : 'share.submit')}
      {#if mode === 'text'}<kbd class="go-kbd" aria-hidden="true">{mod}<Icon name="enter" size={12} /></kbd>{/if}
    </Button>
  </div>

  <TagPicker bind:value={tags} bind:creating={tagBusy} disabled={busy || (mode === 'file' && !filesOn)} />
  {#if more}
    <div class="more" id="{id}-more">
      <label class="cell grow">
        <span class="k">{t('composer.title')}</span>
        <input class="inline" bind:value={title} placeholder={t('share.optional')} maxlength="300" />
      </label>
    </div>
  {/if}
  </fieldset>
  {#if phase.kind === 'uploading'}
    <div class="upload-actions">
      <Button variant="danger" class="cancel-upload" onclick={() => phase.kind === 'uploading' && phase.controller.abort()}>
        {t('share.cancel')}
      </Button>
    </div>
  {/if}
</form>

{#if error}
  <p class="problem" id="{id}-error" role="alert"><Icon name="alert" size={14} />{error.text}</p>
{:else if note}
  <p class="note" id="{id}-note">{note}</p>
{/if}

<style>
  .upload-actions {
    display: flex;
    justify-content: flex-end;
    padding: 8px 10px;
    --hbt: var(--line);
    --control-size: var(--control-option);
  }
  .off a { color:var(--accent); }
  .composer {
    border: 0; --hbt: var(--line-2); --hbr: var(--line-2); --hbb: var(--line-2); --hbl: var(--line-2);
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow: var(--hair-shadow);
  }

  .composer:focus-within,
  .composer.dragging {
    --hbt: var(--accent); --hbr: var(--accent); --hbb: var(--accent); --hbl: var(--accent);
  }

  .composer.invalid {
    --hbt: var(--danger); --hbr: var(--danger); --hbb: var(--danger); --hbl: var(--danger);
  }

  .body {
    display: block;
    width: 100%;
    min-height: 128px;
    padding: 14px 16px;
    border: 0; --hbt: transparent; --hbr: transparent; --hbb: transparent; --hbl: transparent;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    background: transparent;
    color: var(--text);
    font-size: var(--input-font-size, 13px);
    line-height: 1.6;
    resize: none;
  }

  .body.mono {
    font-family: var(--font-mono);
    font-size: var(--input-font-size, 13px);
    tab-size: 4;
    white-space: pre;
    overflow-x: auto;
  }

  .body:focus {
    outline: none;
  }

  .drop {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 112px;
    padding: 14px 16px;
  }

  .dragging .drop {
    background: color-mix(in oklab, var(--accent-soft) 60%, var(--surface));
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  }

  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    color: var(--text-2);
    font-size: 13px;
    text-align: center;
  }

  .empty :global(.icon) {
    color: var(--text-3);
  }

  .choose {
    color: var(--accent);
    font-weight: 500;
    text-decoration: underline;
    text-decoration-color: var(--accent-line);
    text-underline-offset: 3px;
  }

  .choose:hover {
    text-decoration-color: currentColor;
  }

  .limit {
    color: var(--text-3);
    font-size: 12px;
  }

  .off {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: var(--text-2);
    font-size: 13px;
    text-align: center;
  }

  .off :global(.icon) {
    color: var(--text-3);
  }

  .picked {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .ficon {
    display: grid;
    flex: none;
    width: 40px;
    height: 40px;
    place-items: center;
    border-radius: var(--radius);
    background: var(--surface-2);
    color: var(--text-2);
  }

  .finfo {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .fname {
    overflow: hidden;
    color: var(--text);
    font-size: 13px;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .fmeta > span + span {
    margin-left: 12px;
  }

  .fmeta {
    overflow: hidden;
    color: var(--text-3);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .x {
    display: grid;
    flex: none;
    width: 30px;
    height: 30px;
    place-items: center;
    border-radius: var(--radius-sm);
    color: var(--text-3);
  }

  .x:hover:not(:disabled) {
    background: var(--surface-2);
    color: var(--text);
  }

  .progress {
    height: 4px;
    margin-top: 14px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--surface-3);
  }

  .progress span {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--accent);
    transition: width 250ms linear;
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

  .count {
    color: var(--text-3);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .count.over {
    color: var(--danger);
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
    min-width: 0;
    height: var(--control-field);
    min-height: max(var(--control-field), calc(1lh + 8px));
    padding: 0 8px;
    border: 0; --hbt: var(--line-2); --hbr: var(--line-2); --hbb: var(--line-2); --hbl: var(--line-2);
    border-radius: var(--radius);
    background: var(--surface);
    font-size: var(--input-font-size, 13px);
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
    .gap {
      flex-basis: 100%;
      height: 0;
    }
  }

  @media (max-width: 640px), (pointer: coarse) {
    .options {
      padding: 8px 8px 8px 14px;
    }
  }
  .options :global(.creation-action) { margin-left: auto; }
</style>
