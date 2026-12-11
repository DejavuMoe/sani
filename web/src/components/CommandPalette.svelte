<script lang="ts">
  import type { Link, LinkKind, Sort } from '../lib/api';
  import { matchScore, readRecent, remember } from '../lib/commands';
  import { writeFilters, type Filters } from '../lib/filters';
  import { dicts, i18n, t, type Lang, type MessageKey } from '../lib/i18n.svelte';
  import { links } from '../lib/links.svelte';
  import { prefs, type ThemePref } from '../lib/prefs.svelte';
  import { router } from '../lib/router.svelte';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { extractURL, hostOf, pointsAt } from '../lib/url';
  import Icon, { type IconName } from './Icon.svelte';

  type Group = 'input' | 'items' | 'recent' | 'create' | 'view' | 'go' | 'prefs' | 'help' | 'account';

  interface Command {
    id: string;
    group: Group;
    title: string;
    /** Words that also find it: the other language's title and synonyms. */
    keywords?: string;
    icon: IconName;
    /** A page shortcut that does the same, taught here. */
    keys?: string[];
    detail?: string;
    mono?: boolean;
    /** The current choice among alternatives, such as the theme in use. */
    checked?: boolean;
    /** Left out of the opening list and found by typing. */
    later?: boolean;
    run: () => void;
  }

  const groupLabel: Record<Group, MessageKey> = {
    input: 'palette.groupInput',
    items: 'palette.groupItems',
    recent: 'palette.groupRecent',
    create: 'palette.groupCreate',
    view: 'palette.groupView',
    go: 'palette.groupGo',
    prefs: 'palette.groupPrefs',
    help: 'palette.groupHelp',
    account: 'palette.groupAccount',
  };
  const opening: Group[] = ['create', 'view', 'go', 'prefs', 'help', 'account'];
  const themeIcon: Record<ThemePref, IconName> = { system: 'monitor', light: 'sun', dark: 'moon' };
  const kindIcon: Record<LinkKind, IconName> = { url: 'link', text: 'text', file: 'file' };
  const sections: [string, MessageKey, MessageKey, IconName][] = [
    ['appearance', 'settings.appearance', 'palette.kwAppearance', 'monitor'],
    ['domain', 'settings.domain', 'palette.kwDomain', 'globe'],
    ['defaults', 'settings.defaults', 'palette.kwDefaults', 'gauge'],
    ['metadata', 'settings.metadata', 'palette.kwMetadata', 'text'],
    ['tokens', 'settings.tokens', 'palette.kwTokens', 'key'],
    ['tools', 'settings.tools', 'palette.kwTools', 'bookmark'],
    ['data', 'settings.data', 'palette.kwData', 'download'],
    ['account', 'settings.account', 'palette.kwAccount', 'lock'],
    ['about', 'settings.about', 'palette.kwAbout', 'more'],
  ];

  let dialog = $state<HTMLDialogElement>();
  let query = $state('');
  let active = $state(0);
  let recent = $state<string[]>([]);

  /** Every language's words for these keys, so either language finds a command. */
  const both = (...keys: string[]) => keys.map((k) => `${dicts.zh[k] ?? ''} ${dicts.en[k] ?? ''}`).join(' ');

  $effect(() => {
    if (!dialog) return;
    if (ui.palette && session.model.kind === 'ready') {
      if (dialog.open) return;
      query = '';
      active = 0;
      recent = readRecent();
      dialog.showModal();
    } else if (dialog.open) dialog.close();
  });

  // Close only for a press that began on the backdrop, not a text selection
  // dragged out of the field.
  $effect(() => {
    const el = dialog;
    if (!el) return;
    let fromBackdrop = false;
    const down = (e: PointerEvent) => (fromBackdrop = e.target === el);
    const click = (e: MouseEvent) => {
      if (fromBackdrop && e.target === el) ui.palette = false;
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('click', click);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('click', click);
    };
  });

  const onList = $derived(router.current.name === 'links');

  /** Change the list's filters, from the list itself or from another page. */
  function view(change: Partial<Filters>) {
    if (onList) {
      if ('kind' in change) links.setKind(change.kind ?? null);
      if (change.sort) links.setSort(change.sort);
      if ('tag' in change) links.setTag(change.tag ?? null);
      return;
    }
    const search = writeFilters({ query: links.query, kind: links.kind, sort: links.sort, tag: links.tag, ...change });
    router.go(search ? `/?${search}` : '/');
  }

  const commands = $derived.by((): Command[] => {
    const all: Command[] = [];
    const kinds: [LinkKind, MessageKey][] = [['url', 'palette.newUrl'], ['text', 'palette.newText'], ['file', 'palette.newFile']];
    for (const [mode, key] of kinds) {
      all.push({
        id: `new-${mode}`, group: 'create', icon: kindIcon[mode], title: t(key),
        keywords: both(key, `palette.kwNew${mode === 'url' ? 'Url' : mode === 'text' ? 'Text' : 'File'}`),
        keys: mode === 'url' ? ['N'] : undefined,
        run: () => ui.dispatch({ kind: 'compose', mode }),
      });
    }

    const filters: [LinkKind | null, MessageKey][] = [[null, 'palette.kindAll'], ['url', 'palette.kindUrl'], ['text', 'palette.kindText'], ['file', 'palette.kindFile']];
    for (const [kind, key] of filters) {
      all.push({
        id: `kind-${kind ?? 'all'}`, group: 'view', icon: kind ? kindIcon[kind] : 'sliders', title: t(key),
        keywords: both(key, 'palette.kwView'), checked: links.kind === kind, run: () => view({ kind }),
      });
    }
    for (const sort of ['created', 'clicks', 'visited'] satisfies Sort[]) {
      all.push({
        id: `sort-${sort}`, group: 'view', icon: 'sort', title: t('palette.sort', { name: t(`sort.${sort}`) }),
        keywords: both(`sort.${sort}`, 'palette.kwSort'), checked: links.sort === sort, run: () => view({ sort }),
      });
    }
    if (links.tag !== null) {
      all.push({ id: 'tag-any', group: 'view', icon: 'tag', title: t('palette.anyTag'), keywords: both('palette.anyTag', 'palette.kwTag'), run: () => view({ tag: null }) });
    }
    for (const tag of links.tags) {
      all.push({
        id: `tag-${tag.id}`, group: 'view', icon: 'tag', title: t('palette.tag', { name: tag.name }),
        keywords: `${tag.name} ${both('palette.kwTag')}`, checked: links.tag === tag.id, later: true, run: () => view({ tag: tag.id }),
      });
    }
    if (links.tags.length) {
      all.push({
        id: 'tag-untagged', group: 'view', icon: 'tag', title: t('palette.tag', { name: t('tags.untagged') }),
        keywords: both('tags.untagged', 'palette.kwTag'), checked: links.tag === 'untagged', later: true, run: () => view({ tag: 'untagged' }),
      });
    }
    if (links.query || links.kind || links.tag !== null) {
      all.push({
        id: 'clear-filters', group: 'view', icon: 'x', title: t('palette.clearFilters'), keywords: both('palette.clearFilters', 'palette.kwView'),
        run: () => {
          links.clearFilters();
          if (!onList) router.go('/');
        },
      });
    }
    if (links.loaded && !links.stale && !links.picking && links.items.length) {
      all.push({
        id: 'pick', group: 'view', icon: 'select', title: t('bulk.startLabel'), keywords: both('bulk.startLabel', 'palette.kwPick'), keys: ['X'],
        run: () => {
          if (!onList) router.go('/');
          links.startPicking();
        },
      });
    }
    all.push({ id: 'manage-tags', group: 'view', icon: 'tag', title: t('tags.manage'), keywords: both('tags.manage', 'palette.kwTag'), run: () => (links.managingTags = true) });

    if (!onList) {
      all.push({ id: 'go-list', group: 'go', icon: 'arrowLeft', title: t('palette.goList'), keywords: both('palette.goList'), run: () => router.go('/') });
    }
    if (router.current.name !== 'settings') {
      all.push({ id: 'go-settings', group: 'go', icon: 'sliders', title: t('palette.goSettings'), keywords: both('palette.goSettings', 'palette.kwSettings'), run: () => router.go('/settings') });
    }
    for (const [section, key, words, icon] of sections) {
      all.push({
        id: `settings-${section}`, group: 'go', icon, title: t('palette.section', { name: t(key) }),
        keywords: both(key, words, 'settings.title'), later: true, run: () => router.go(`/settings#${section}`),
      });
    }

    for (const theme of ['system', 'light', 'dark'] satisfies ThemePref[]) {
      all.push({
        id: `theme-${theme}`, group: 'prefs', icon: themeIcon[theme], title: t('palette.theme', { name: t(`theme.${theme}`) }),
        keywords: both(`theme.${theme}`, 'palette.kwTheme'), checked: prefs.theme === theme, run: () => prefs.setTheme(theme),
      });
    }
    for (const lang of ['zh', 'en'] satisfies Lang[]) {
      const name: MessageKey = lang === 'zh' ? 'palette.langZh' : 'palette.langEn';
      all.push({
        id: `lang-${lang}`, group: 'prefs', icon: 'globe', title: t('palette.language', { name: t(name) }),
        keywords: both(name, 'palette.kwLang'), checked: i18n.lang === lang, run: () => i18n.set(lang),
      });
    }

    all.push({ id: 'shortcuts', group: 'help', icon: 'keyboard', title: t('keys.title'), keywords: both('keys.title', 'palette.kwShortcuts'), keys: ['?'], run: () => (ui.shortcuts = true) });
    all.push({ id: 'sign-out', group: 'account', icon: 'logout', title: t('auth.signOut'), keywords: both('auth.signOut', 'palette.kwSignOut'), later: true, run: () => void session.signOut() });
    return all;
  });

  /** A loaded item that matches the query, as a way to open it. */
  function itemCommand(link: Link): Command {
    const path = (link.kind === 'url' ? '/' : '/p/') + link.slug;
    return {
      id: `item-${link.id}`, group: 'items', icon: kindIcon[link.kind], title: path, mono: true,
      detail: link.title || link.content?.preview || link.content?.name || link.host,
      run: () => ui.dispatch({ kind: 'open', id: link.id }),
    };
  }

  /** What the reader typed may itself be the thing to act on. */
  function inputCommands(q: string): { cmd: Command; score: number }[] {
    const out: { cmd: Command; score: number }[] = [];
    const url = extractURL(q);
    if (url && !pointsAt(url, [hostOf(session.origin), location.host])) {
      out.push({
        cmd: { id: 'shorten', group: 'input', icon: 'link', title: t('palette.shorten', { url }), run: () => ui.dispatch({ kind: 'shorten', url }) },
        score: /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? 20 : 3.5,
      });
    }
    out.push({
      cmd: { id: 'search', group: 'input', icon: 'search', title: t('palette.search', { q }), run: () => ui.dispatch({ kind: 'search', query: q }) },
      score: 0.5,
    });
    return out;
  }

  const groups = $derived.by((): { group: Group; items: Command[] }[] => {
    const q = query.trim();
    if (!q) {
      const byId = new Map(commands.map((c) => [c.id, c]));
      const used = recent.map((id) => byId.get(id)).filter((c): c is Command => !!c);
      const shown = new Set(used.map((c) => c.id));
      const out = used.length ? [{ group: 'recent' as Group, items: used }] : [];
      for (const group of opening) {
        const items = commands.filter((c) => c.group === group && !c.later && !shown.has(c.id));
        if (items.length) out.push({ group, items });
      }
      return out;
    }
    const scored: { cmd: Command; score: number }[] = [];
    for (const cmd of commands) {
      const score = matchScore(q, cmd);
      if (score) scored.push({ cmd, score: score + (recent.includes(cmd.id) ? 0.5 : 0) });
    }
    const items: { cmd: Command; score: number }[] = [];
    for (const link of links.items) {
      const score = matchScore(q, { title: link.slug, keywords: [link.title, link.url, link.content?.name ?? link.content?.preview ?? ''].join(' ') });
      if (score) items.push({ cmd: itemCommand(link), score });
    }
    items.sort((a, b) => b.score - a.score);
    scored.push(...items.slice(0, 5), ...inputCommands(q));

    // Groups follow their best match; within a group, the best comes first.
    const byGroup = new Map<Group, { cmd: Command; score: number }[]>();
    for (const entry of scored) {
      const list = byGroup.get(entry.cmd.group) ?? [];
      list.push(entry);
      byGroup.set(entry.cmd.group, list);
    }
    return [...byGroup]
      .map(([group, list]) => ({ group, list: list.sort((a, b) => b.score - a.score) }))
      .sort((a, b) => b.list[0].score - a.list[0].score)
      .map(({ group, list }) => ({ group, items: list.map((x) => x.cmd) }));
  });

  const flat = $derived(groups.flatMap((g) => g.items));
  const indexOf = $derived(new Map(flat.map((cmd, i) => [cmd.id, i])));
  // The list can shrink under a still pointer or cursor (tags arriving, a
  // deleted link), so the highlight never points past its end.
  const current = $derived(Math.min(active, Math.max(flat.length - 1, 0)));

  function run(cmd: Command) {
    if (cmd.group !== 'input' && cmd.group !== 'items') recent = remember(recent, cmd.id);
    // Close first, so focus returns to the page before the command moves it.
    dialog?.close();
    ui.palette = false;
    cmd.run();
  }

  function move(to: number) {
    if (!flat.length) return;
    active = (to + flat.length) % flat.length;
    document.getElementById(`palette-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.isComposing) return;
    const ctrlOnly = e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
    if (e.key === 'ArrowDown' || (ctrlOnly && e.key === 'n')) {
      e.preventDefault();
      move(current + 1);
    } else if (e.key === 'ArrowUp' || (ctrlOnly && e.key === 'p')) {
      e.preventDefault();
      move(current - 1);
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault();
      const to = current + (e.key === 'PageDown' ? 5 : -5);
      move(Math.max(0, Math.min(flat.length - 1, to)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const cmd = flat[current];
      if (cmd) run(cmd);
    }
  }
</script>

<dialog bind:this={dialog} class="palette" aria-label={t('palette.title')} onclose={() => (ui.palette = false)}>
  <div class="field">
    <Icon name="search" class="lead" />
    <!-- svelte-ignore a11y_autofocus -->
    <input
      bind:value={query}
      class="query"
      type="text"
      role="combobox"
      aria-label={t('palette.title')}
      aria-expanded="true"
      aria-controls="palette-list"
      aria-autocomplete="list"
      aria-activedescendant={flat.length ? `palette-option-${current}` : undefined}
      placeholder={t('palette.placeholder')}
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      enterkeyhint="go"
      autofocus
      oninput={() => (active = 0)}
      {onkeydown}
    />
    <kbd class="esc" aria-hidden="true">Esc</kbd>
  </div>
  <div class="list" id="palette-list" role="listbox" aria-label={t('palette.title')}>
    {#each groups as section (section.group)}
      <div class="section" role="presentation">
        <div class="heading" id="palette-group-{section.group}" aria-hidden="true">{t(groupLabel[section.group])}</div>
        <div role="group" aria-labelledby="palette-group-{section.group}">
          {#each section.items as cmd (cmd.id)}
            {@const i = indexOf.get(cmd.id) ?? 0}
            <div
              id="palette-option-{i}"
              class={['option', i === current && 'active']}
              role="option"
              tabindex="-1"
              aria-selected={i === current}
              onpointermove={() => {
                if (current !== i) active = i;
              }}
              onclick={() => run(cmd)}
              onkeydown={(e) => e.key === 'Enter' && run(cmd)}
            >
              <Icon name={cmd.icon} class="icon" />
              <span class="text">
                <span class={['name', cmd.mono && 'mono']}>{cmd.title}</span>
                {#if cmd.detail}<span class="detail">{cmd.detail}</span>{/if}
              </span>
              {#if cmd.checked}
                <Icon name="check" class="check" stroke={2} />
                <span class="sr-only">{t('palette.current')}</span>
              {/if}
              {#if cmd.keys}
                <span class="keys" aria-hidden="true">{#each cmd.keys as k (k)}<kbd>{k}</kbd>{/each}</span>
              {/if}
            </div>
          {/each}
        </div>
      </div>
    {/each}
    {#if !flat.length}
      <p class="none">{t('palette.none')}</p>
    {/if}
  </div>
  <div class="foot" aria-hidden="true">
    <span><kbd>↑</kbd><kbd>↓</kbd>{t('palette.hintMove')}</span>
    <span><kbd>↵</kbd>{t('palette.hintRun')}</span>
    <span><kbd>Esc</kbd>{t('palette.hintClose')}</span>
  </div>
  <span class="sr-only" role="status">{query.trim() ? t('palette.results', { n: flat.length }) : ''}</span>
</dialog>

<style>
  .palette {
    width: min(560px, calc(100vw - 32px));
    max-height: min(520px, calc(100dvh - 96px));
    /* Anchored near the top, so the field stays put while results change. */
    margin: 12dvh auto auto;
    padding: 0;
    overflow: hidden;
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

  .palette[open] {
    display: flex;
    flex-direction: column;
  }

  .palette:not([open]) {
    opacity: 0;
    transform: translateY(-4px) scale(0.99);
  }

  @starting-style {
    .palette[open] {
      opacity: 0;
      transform: translateY(-4px) scale(0.99);
    }
  }

  .palette::backdrop {
    background: var(--scrim);
    opacity: 1;
    transition:
      opacity 250ms var(--ease),
      overlay 250ms allow-discrete,
      display 250ms allow-discrete;
  }

  .palette:not([open])::backdrop {
    opacity: 0;
  }

  @starting-style {
    .palette[open]::backdrop {
      opacity: 0;
    }
  }

  .field {
    display: flex;
    flex: none;
    align-items: center;
    gap: 10px;
    padding: 0 14px;
    --hbb: var(--line);
  }

  .field:focus-within {
    --hbb: var(--accent);
  }

  .field :global(.lead) {
    color: var(--text-3);
  }

  .query {
    flex: 1;
    min-width: 0;
    height: 50px;
    padding: 0;
    border: 0;
    outline: none;
    background: none;
    color: var(--text);
    font-size: max(15px, var(--input-font-size));
  }

  .esc,
  .foot kbd {
    height: 20px;
    font-size: 11px;
  }

  .list {
    flex: 1;
    min-height: 0;
    padding: 6px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scroll-padding: 6px;
  }

  .heading {
    padding: 10px 10px 4px;
    color: var(--text-3);
    font-size: 12px;
    font-weight: 500;
  }

  .section:first-child .heading {
    padding-top: 4px;
  }

  .option {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--control-option);
    padding: 6px 10px;
    border-radius: var(--radius);
    color: var(--text);
    cursor: pointer;
    scroll-margin: 6px;
  }

  .option.active {
    background: var(--surface-2);
  }

  .option :global(.icon) {
    color: var(--text-3);
  }

  .option.active :global(.icon) {
    color: var(--text-2);
  }

  .text {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    flex: none;
    max-width: 100%;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name.mono {
    font-size: 12.5px;
  }

  .detail {
    overflow: hidden;
    min-width: 0;
    color: var(--text-3);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .option :global(.check) {
    color: var(--accent);
  }

  .keys {
    display: flex;
    gap: 4px;
  }

  .keys kbd {
    min-width: 20px;
    height: 20px;
  }

  .none {
    padding: 20px 10px;
    color: var(--text-3);
    text-align: center;
  }

  .foot {
    display: flex;
    flex: none;
    gap: 16px;
    padding: 8px 14px;
    color: var(--text-3);
    font-size: 12px;
    --hbt: var(--line);
  }

  .foot span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .foot span kbd:last-of-type {
    margin-right: 2px;
  }

  @media (max-width: 640px), (pointer: coarse) {
    .palette {
      margin-top: 8px;
      max-height: calc(100dvh - 16px);
    }

    .option {
      min-height: 44px;
    }

    .esc,
    .foot,
    .keys {
      display: none;
    }
  }
</style>
