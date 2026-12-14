<script lang="ts">
  import { tooltip } from '../lib/tooltip';
  import TagList from './TagList.svelte';
  import { tick, untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { slide } from 'svelte/transition';
  import { copyShare } from '../lib/access';
  import { api, ApiError, type Link, type LinkStats } from '../lib/api';
  import { clock } from '../lib/clock.svelte';
  import { copyText } from '../lib/clipboard';
  import { errorText, formatDateTime, formatNumber, formatRelative, t, type MessageKey } from '../lib/i18n.svelte';
  import { links } from '../lib/links.svelte';
  import { download, fileName, qrPNG, qrSVG } from '../lib/qr';
  import { Resource } from '../lib/resource.svelte';
  import { cachedStats, pendingStats, rememberStats } from '../lib/stats-cache';
  import { toasts } from '../lib/toast.svelte';
  import { formatSize, mediaType } from '../lib/size';
  import { stripScheme } from '../lib/url';
  import BarChart from './BarChart.svelte';
  import Button from './Button.svelte';
  import Icon from './Icon.svelte';
  import LinkEditor from './LinkEditor.svelte';
  import QRCode from './QRCode.svelte';
  import Segmented from './Segmented.svelte';

  let { link }: { link: Link } = $props();

  const id = $derived(link.id);
  const editing = $derived(links.editingId === link.id);

  let range = $state(30);
  let refetching = $state(false);

  // The stats on screen and the range they belong to; a reload keeps both.
  const statsRes = new Resource<{ stats: LinkStats; range: number }>();
  const stats = $derived(statsRes.value?.stats ?? null);
  const statsRange = $derived(statsRes.value?.range ?? 30);
  const loading = $derived(statsRes.loading);
  const failed = $derived(statsRes.failed);

  // Depends on the id and range only: new click counts arriving for the
  // same link must not refetch the stats.
  $effect(() => {
    const linkId = id;
    const days = range;
    untrack(() => load(linkId, days));
    // Stats asked for another range, or for a detail that has closed, must not land.
    return () => statsRes.invalidate();
  });

  let opened = false;

  async function load(linkId: number, days: number) {
    // Figures on hand show at once. Opening right after the hover that
    // fetched them asks nothing more; any other load, such as choosing a
    // range again, still asks underneath, so the chosen range is current.
    const opening = !opened;
    opened = true;
    const cached = cachedStats(linkId, days);
    if (cached) {
      statsRes.value = { stats: cached.stats, range: days };
      if (cached.fresh && opening) {
        statsRes.phase = 'ready';
        return;
      }
    }
    const outcome = await statsRes.run(
      (signal) =>
        (pendingStats(linkId, days) ?? api.stats(linkId, days, signal)).then((stats) => {
          rememberStats(linkId, days, stats);
          return { stats, range: days };
        }),
      () => linkId === id && days === range,
    );
    if (outcome.status === 'ready') {
      links.upsert({ ...outcome.value.stats.link, spark: undefined });
    } else if (outcome.status === 'failed') {
      const e = outcome.error;
      // A link gone from the server closes its own detail, never one opened since.
      if (e instanceof ApiError && e.code === 'not_found' && !editing && links.expandedId === linkId) links.expandedId = null;
    }
  }

  /** Delete, and hand focus to the row that takes this one's place. */
  function remove() {
    const gone = link.id;
    void links.remove(link);
    void tick().then(() => {
      if (links.selectedId === null || links.selectedId === gone) return;
      document.querySelector<HTMLElement>(`[data-link="${links.selectedId}"] .main`)?.focus({ preventScroll: true });
    });
  }

  const today = $derived(stats ? stats.days[stats.days.length - 1].count : (link.spark?.[13] ?? 0));
  const visitsLabel = $derived(
    link.kind === 'text' ? t('detail.views') : link.kind === 'file' ? t('detail.downloads') : t('detail.clicks'),
  );

  // Object replacements from stats/list refreshes must not reload an unchanged body.
  const kind = $derived(link.kind);
  const updatedAt = $derived(link.updatedAt);
  const bodyRes = new Resource<{ id: number; text: string }>();
  const body = $derived(bodyRes.value?.id === id ? bodyRes.value.text : null);
  const bodyLoading = $derived(bodyRes.loading);
  const bodyFailed = $derived(bodyRes.failed);
  let bodyRetry = $state(0);
  $effect(() => {
    if (kind !== 'text') return;
    const linkId = id;
    void updatedAt;
    void bodyRetry;
    untrack(() => {
      void bodyRes.run((signal) => api.linkText(linkId, signal).then((r) => ({ id: linkId, text: r.text })));
    });
    // A body from a superseded link must not land.
    return () => bodyRes.invalidate();
  });

  async function copyBody() {
    if (body !== null && (await copyText(body))) toasts.success(t('share.textCopied'));
  }

  async function copyRaw() {
    const raw = link.content?.rawUrl;
    if (raw && (await copyText(raw))) toasts.success(t('act.copied'), { detail: stripScheme(raw) });
  }

  let passwordShown = $state(false);
  // A new password, or another link, starts hidden again.
  $effect(() => {
    void link.password;
    void id;
    passwordShown = false;
  });

  async function copyPassword() {
    if (link.password && (await copyText(link.password))) toasts.success(t('access.passwordCopied'));
  }

  async function refetch() {
    refetching = true;
    try {
      links.upsert(await api.refreshLink(link.id));
    } catch (e) {
      toasts.error(errorText(e instanceof ApiError ? e.code : 'unknown'));
    } finally {
      refetching = false;
    }
  }

  async function png() {
    download(fileName(link.slug, 'png'), await qrPNG(link.shortUrl));
  }

  function svg() {
    download(fileName(link.slug, 'svg'), new Blob([qrSVG(link.shortUrl)], { type: 'image/svg+xml' }));
  }

  const redirectLabel = $derived(
    link.redirect === 301 || link.redirect === 308 ? t('redirect.301') : t('redirect.302'),
  );
</script>

<div class="detail" id="detail-{link.id}" transition:slide={{ duration: prefersReducedMotion.current ? 0 : 250, easing: cubicOut }}>
  {#if editing}
    <LinkEditor {link} />
  {:else}
    <div class="grid">
      <div class="main">
        <div class="short">
          <a class="short-url" href={link.shortUrl} target="_blank" rel="noopener">{stripScheme(link.shortUrl)}</a>
          <div class="short-actions">
            <Button size="sm" icon="copy" onclick={() => copyShare(link)}>{t(link.password ? 'access.copyBoth' : 'act.copy')}</Button>
            <Button size="sm" icon="open" onclick={() => open(link.shortUrl, '_blank', 'noopener')}>
              {t('act.open')}
            </Button>
          </div>
        </div>
        {#if link.kind === 'text' && link.content}
          {@const c = link.content}
          <section class="content" aria-label={t('detail.text')}>
            <div class="content-head">
              <span class="content-meta">
                <span>{c.format === 'code' ? t('format.code') : t('format.plain')}</span><span>{t('share.lines', { n: c.lines ?? 0 })}</span><span>{formatSize(c.size)}</span>
              </span>
              <Button size="sm" variant="ghost" icon="copy" disabled={body === null} onclick={copyBody}>{t('share.copyText')}</Button>
            </div>
            <div class="preview-shell" aria-busy={bodyLoading}>
              {#if body !== null}
                <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
                <pre class={['preview', c.format === 'code' && 'code']} tabindex="0">{body}</pre>
              {/if}
              {#if body === null || bodyFailed || bodyLoading}
                <div
                  class={bodyFailed ? 'state-notice error preview-error' : body === null ? 'preview-state' : 'preview-update'}
                  role={bodyFailed ? 'alert' : 'status'}
                >
                  <span>{bodyFailed ? t('detail.bodyLoadFailed') : body === null ? t('share.loading') : t('detail.bodyUpdating')}</span>
                  {#if bodyFailed}
                    <Button size="sm" onclick={() => bodyRetry++}>{t('act.retry')}</Button>
                  {/if}
                </div>
              {/if}
            </div>
          </section>
        {:else if link.kind === 'file' && link.content}
          {@const c = link.content}
          <section class="content file" aria-label={t('detail.file')}>
            <span class="ficon"><Icon name="file" size={18} /></span>
            <span class="finfo">
              <span class="fname">{c.name}</span>
              <span class="fmeta"><span>{mediaType(c.type)}</span><span>{formatSize(c.size)}</span></span>
              <span class="sum" use:tooltip={c.sha256}>SHA-256 {c.sha256?.slice(0, 16)}…</span>
            </span>
            {#if c.rawUrl}
              <Button size="sm" variant="ghost" icon="link" onclick={copyRaw}>{t('share.copyRaw')}</Button>
            {/if}
          </section>
        {:else}
          <p class="dest">
            <span class="dest-k">{t('detail.destination')}</span>
            <a href={link.url} target="_blank" rel="noopener noreferrer">{link.url}</a>
          </p>
        {/if}

        {#if link.status !== 'active'}
          <div class="unavailable" role="status">
            <span><strong>{t('access.unavailable')}</strong>{t(`status.${link.status}` as MessageKey)}</span>
            <Button size="sm" onclick={() => (links.editingId = link.id)}>{t('access.edit')}</Button>
          </div>
        {/if}
        {#if link.tags.length}<div class="tag-detail"><span>{t('tags.label')}</span><TagList ids={link.tags} /></div>{/if}
        <div class="stats-head">
          <dl class="figs">
            <div>
              <dt>{visitsLabel}</dt>
              <dd>{formatNumber(link.clicks)}</dd>
            </div>
            <div>
              <dt>{t('detail.today')}</dt>
              <dd>{stats ? formatNumber(today) : '—'}</dd>
            </div>
            <div>
              <dt>{t('detail.lastVisit')}</dt>
              <dd class="soft">{link.lastClickAt ? formatRelative(link.lastClickAt, clock.now) : t('detail.never')}</dd>
            </div>
          </dl>
          <Segmented
            size="sm"
            label={t('detail.chart')}
            value={range}
            onchange={(v) => (range = v)}
            options={[7, 30, 90].map((n) => ({ value: n, label: t('detail.days', { n }) }))}
          />
        </div>

        {#if failed}<div class="state-notice error" role="alert"><span>{stats ? t('detail.statsStale',{n:statsRange}) : t('detail.statsFailed')}</span><Button size="sm" onclick={()=>load(id,range)}>{t('act.retry')}</Button></div>{/if}
        {#if stats}
          <BarChart days={stats.days} dim={loading} label={t('detail.chartRange',{n:statsRange})} empty={t('detail.noVisits')} />
          {#if stats.referrers.length > 0}
            <section class="refs">
              <h2>{t('detail.referrers')}</h2>
              <ul>
                {#each stats.referrers as r (r.host)}
                  {@const share = stats.referrersTotal ? r.count / stats.referrersTotal : 0}
                  <li>
                    <span class={['host', (!r.host || r.host === '*') && 'direct']}>
                      {r.host === '*' ? t('detail.otherSites') : r.host || t('detail.direct')}
                    </span>
                    <span class="n">{formatNumber(r.count)}</span>
                    <span class="pct">{Math.round(share * 100)}%</span>
                    <span class="track" aria-hidden="true"><span class="fill" style:width="{Math.max(1, share * 100)}%"></span></span>
                  </li>
                {/each}
              </ul>
            </section>
          {/if}
        {:else if !failed}
          <div class="chart-placeholder" aria-busy="true"></div>
        {/if}
      </div>

      <aside class="side">
        <div class="qr">
          <QRCode value={link.shortUrl} size={116} label={t('detail.qrLabel', { url: stripScheme(link.shortUrl) })} />
          <div class="qr-actions">
            <Button size="sm" variant="ghost" icon="download" onclick={png}>PNG</Button>
            <Button size="sm" variant="ghost" onclick={svg}>SVG</Button>
          </div>
        </div>
        <dl class="meta">
          <div>
            <dt>{t('detail.created')}</dt>
            <dd>{formatDateTime(link.createdAt, clock.now)}</dd>
          </div>
          <div>
            <dt>{t('detail.expires')}</dt>
            <dd class={link.status === 'expired' ? 'warn' : ''}>
              {link.expiresAt ? formatDateTime(link.expiresAt, clock.now) : t('expiry.never')}
            </dd>
          </div>
          <div>
            <dt>{t('detail.limit')}</dt>
            <dd class={link.status === 'exhausted' ? 'warn' : ''}>
              {link.maxClicks
                ? t('detail.used', { n: formatNumber(Math.min(link.clicks, link.maxClicks)), max: formatNumber(link.maxClicks) })
                : t('access.noLimit')}
            </dd>
          </div>
          <div class="password-row">
            <dt>{t('access.password')}</dt>
            {#if link.password}
              <dd class="password">
                <span class="code" aria-label={passwordShown ? undefined : t('access.hidden')}>{passwordShown ? link.password : '••••••'}</span>
                <Button size="sm" variant="ghost" icon={passwordShown ? 'eyeOff' : 'eye'} aria-label={t(passwordShown ? 'access.hide' : 'access.show')} aria-pressed={passwordShown} onclick={() => (passwordShown = !passwordShown)} />
                <Button size="sm" variant="ghost" icon="copy" aria-label={t('access.copyPassword')} onclick={copyPassword} />
              </dd>
            {:else}
              <dd>{t('access.noPassword')}</dd>
            {/if}
          </div>
          {#if link.kind === 'url'}
            <div>
              <dt>{t('detail.redirect')}</dt>
              <dd>{redirectLabel} <span class="code">{link.redirect}</span></dd>
            </div>
          {/if}
        </dl>
        {#if link.kind === 'url' && (link.redirect === 301 || link.redirect === 308)}<div class="access-rules"><p>{t('rules.permanent')}</p></div>{/if}
      </aside>
    </div>

    <footer class="actions">
      <Button size="sm" icon="edit" onclick={() => (links.editingId = link.id)}>
        {t('act.edit')}<kbd>E</kbd>
      </Button>
      <Button size="sm" variant="ghost" icon={link.enabled ? 'pause' : 'power'} onclick={() => links.setEnabled(link, !link.enabled)}>
        {link.enabled ? t('detail.disable') : t('detail.enable')}
      </Button>
      {#if link.meta !== 'manual'}
        <Button size="sm" variant="ghost" icon="refresh" loading={refetching} onclick={refetch}>
          {refetching ? t('detail.fetching') : t('detail.refetch')}
        </Button>
      {/if}
      <span class="spacer"></span>
      <Button size="sm" variant="danger" icon="trash" onclick={remove}>{t('act.delete')}</Button>
    </footer>
  {/if}
</div>

<style>
  .detail {
    border-top: 0; --hbt: var(--line);
    background: var(--surface);
  }

  .grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 208px;
    gap: 28px;
    padding: 20px 20px 18px 16px;
  }

  .short {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
  }

  .short-url {
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--text);
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 500;
  }

  .short-url:hover {
    color: var(--accent);
  }

  .short-actions {
    display: flex;
    gap: 4px;
  }

  .dest {
    display: flex;
    gap: 10px;
    margin-top: 8px;
    font-size: 13px;
    line-height: 1.55;
  }

  .dest-k {
    flex: none;
    color: var(--text-3);
  }

  .dest a {
    min-width: 0;
    color: var(--text-2);
    overflow-wrap: anywhere;
    text-decoration: underline;
    text-decoration-color: var(--line-2);
    text-underline-offset: 3px;
  }

  .dest a:hover {
    color: var(--text);
    text-decoration-color: currentColor;
  }

  .content {
    margin-top: 14px;
  }

  .content-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 6px;
  }

  .content-meta {
    color: var(--text-3);
    font-size: 12px;
  }

  /* Metadata runs are spaced, not dotted. */
  .content-meta > span + span,
  .fmeta > span + span {
    margin-left: 12px;
  }

  .unavailable {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 16px;
    padding: 8px 8px 8px 14px;
    border-radius: var(--radius);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: 13px;
  }

  .unavailable strong {
    margin-right: 8px;
    color: var(--text);
    font-weight: 600;
  }

  .preview {
    max-height: 280px;
    margin: 0;
    padding: 12px 14px;
    overflow: auto;
    scrollbar-gutter: stable;
    border: 0; --hbt: var(--line); --hbr: var(--line); --hbb: var(--line); --hbl: var(--line);
    border-radius: var(--radius);
    background: var(--surface-2);
    color: var(--text);
    font-family: var(--font-sans);
    font-size: 13px;
    line-height: 1.6;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .preview-state {
    min-height: 92px;
    padding: 18px 14px;
    border: 0; --hbt: var(--line); --hbr: var(--line); --hbb: var(--line); --hbl: var(--line);
    border-radius: var(--radius);
    background: var(--surface-2);
  }

  .preview-state,
  .preview-update {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    color: var(--text-2);
    font-size: 13px;
  }

  .preview-update {
    margin-top: 8px;
    color: var(--text-3);
    font-size: 12px;
  }

  .preview-error {
    margin-bottom: 0;
  }

  .preview-shell > .preview-error:first-child {
    margin-top: 0;
  }

  .preview.code {
    font-family: var(--font-mono);
    font-size: 12px;
    white-space: pre;
    overflow-wrap: normal;
    tab-size: 4;
  }

  .content.file {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 12px 12px 14px;
    border: 0; --hbt: var(--line); --hbr: var(--line); --hbb: var(--line); --hbl: var(--line);
    border-radius: var(--radius);
  }

  .ficon {
    display: grid;
    flex: none;
    width: 38px;
    height: 38px;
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
    font-size: 13px;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .fmeta {
    color: var(--text-2);
    font-size: 12px;
  }

  .sum {
    color: var(--text-3);
    font-family: var(--font-mono);
    font-size: 12px;
  }

  .stats-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    margin: 22px 0 18px;
  }

  .figs {
    display: flex;
    gap: 28px;
    margin: 0;
  }

  .figs dt {
    color: var(--text-3);
    font-size: 12px;
  }

  .figs dd {
    margin: 2px 0 0;
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.2;
    /* Figures that change with the range keep their width. */
    font-variant-numeric: tabular-nums;
  }

  .figs dd.soft {
    /* Puts the 14px text on the 22px figures' baseline. */
    padding-top: 8px;
    color: var(--text-2);
    font-size: 13px;
    font-weight: 500;
    letter-spacing: 0;
  }

  .chart-placeholder {
    height: 148px;
  }

  .refs {
    margin-top: 22px;
  }

  .refs h2 {
    margin-bottom: 8px;
    color: var(--text-3);
    font-size: 12px;
    font-weight: 500;
  }

  .refs ul {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .refs li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 40px;
    gap: 4px 12px;
    align-items: baseline;
    font-size: 13px;
  }

  .refs .host {
    overflow: hidden;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .refs .direct {
    color: var(--text-2);
  }

  .refs .n,
  .refs .pct {
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .refs .pct {
    color: var(--text-3);
  }

  .track {
    grid-column: 1 / -1;
    height: 3px;
    border-radius: 2px;
    background: var(--surface-2);
  }

  .fill {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--accent);
  }

  .side {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .qr {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 14px 12px 8px;
    border: 0; --hbt: var(--line); --hbr: var(--line); --hbb: var(--line); --hbl: var(--line);
    border-radius: var(--radius-lg);
  }

  .qr :global(.qr) {
    padding: 6px;
    border-radius: var(--radius-sm);
    background: #fff;
    box-sizing: content-box;
  }

  .qr-actions {
    display: flex;
    gap: 2px;
  }

  .meta {
    display: grid;
    gap: 9px;
    margin: 0;
    font-size: 12px;
  }

  .meta div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  /* Masked until shown; the two square actions sit on the row's end. A
     password too long for the row takes a line of its own and wraps there,
     so it never pushes them out of the card. */
  .meta .password-row {
    flex-wrap: wrap;
  }

  .meta .password {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    margin: -6px -6px -6px auto;
  }

  .meta .password .code {
    min-width: 0;
    margin-right: 4px;
    color: var(--text);
    letter-spacing: 0.04em;
    text-align: left;
    overflow-wrap: anywhere;
    word-break: break-all;
  }

  .meta dt {
    color: var(--text-3);
    white-space: nowrap;
  }

  .meta dd {
    margin: 0;
    color: var(--text);
    text-align: right;
  }

  .meta .warn {
    color: var(--warning);
  }

  /* The redirect status code. Scoped to the meta list: a bare .code would
     also match the code preview and dim it. */
  .meta .code {
    color: var(--text-3);
    font-family: var(--font-mono);
    font-size: 12px;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    padding: 10px 12px 12px 16px;
    border-top: 0; --hbt: var(--line);
  }

  .actions kbd {
    margin-left: 2px;
    min-width: 16px;
    height: 16px;
    font-size: 12px;
  }

  .spacer {
    flex: 1;
  }

  @media (max-width: 760px) {
    .grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 22px;
    }

    .side {
      flex-direction: row;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 20px;
    }

    .meta {
      flex: 1;
    }

    .access-rules {
      flex-basis: 100%;
    }
  }

  @media (max-width: 640px) {
    .grid {
      padding: 16px 14px;
    }

    .figs {
      gap: 20px;
    }

    .figs dd {
      font-size: 20px;
    }

    .figs dd.soft {
      padding-top: 5px;
    }

    .actions kbd {
      display: none;
    }
  }
</style>
