import { editor } from './editor.svelte';
import { SvelteSet } from 'svelte/reactivity';
import {
  api,
  ApiError,
  type BulkAction,
  type FileFields,
  type Link,
  type LinkInput,
  type LinkKind,
  type Overview,
  type Sort,
  type Tag,
  type TagCatalog,
  type TagColor,
  type TagFilter,
  type UploadResume,
} from './api';
import { errorText, t } from './i18n.svelte';
import { Resource } from './resource.svelte';
import { toasts } from './toast.svelte';
import { lookupKey } from './key';

const PAGE = 50;
/** The server takes at most this many links per bulk request. */
export const MAX_PICK = 500;

/** Two explicit machines replace the old loose flags:
 * phase: loading → ready | failed; load() or search() → loading.
 * sync (while ready): idle → refreshing | paging → idle | refreshFailed | pagingFailed;
 * a refresh that would unmount a dirty editor's row → held, and the editor
 * settling (saved, discarded, reverted, closed) → refreshing. load() resets sync to idle. */
type ListPhase = 'loading' | 'ready' | 'failed';
type SyncState = 'idle' | 'refreshing' | 'paging' | 'pagingFailed' | 'refreshFailed' | 'held';

/** Mutually exclusive row/bulk interaction state.
 * In browse mode, editingId !== null always implies expandedId === editingId. */
export type InteractionMode =
  | { mode: 'browse'; expandedId: number | null; editingId: number | null }
  | { mode: 'pick'; busy: boolean; anchor: number | null };

class LinksStore {
  items = $state<Link[]>([]);
  total = $state(0);
  next = $state<string | null>(null);
  query = $state('');
  sort = $state<Sort>('created');
  /** Show only links of this kind; null shows all of them. */
  kind = $state<LinkKind | null>(null);
  tag = $state<TagFilter>(null);
  readonly tagCatalog = new Resource<TagCatalog>();
  managingTags = $state(false);

  get tags(): Tag[] { return this.tagCatalog.value?.items ?? []; }
  set tags(items: Tag[]) {
    this.tagCatalog.value = {
      items,
      total: this.tagCatalog.value?.total ?? 0,
      untagged: this.tagCatalog.value?.untagged ?? 0,
    };
  }
  readonly tagById = $derived(new Map(this.tags.map((tag) => [tag.id, tag])));
  get allCount(): number { return this.tagCatalog.value?.total ?? 0; }
  get untaggedCount(): number { return this.tagCatalog.value?.untagged ?? 0; }
  get tagsLoaded(): boolean { return this.tagCatalog.value !== null; }
  set tagsLoaded(loaded: boolean) {
    if (!loaded) {
      this.tagCatalog.reset();
    } else if (this.tagCatalog.value === null) {
      this.tagCatalog.value = { items: [], total: 0, untagged: 0 };
      this.tagCatalog.phase = 'ready';
    }
  }
  get tagsFailed(): boolean { return this.tagCatalog.failed; }
  set tagsFailed(failed: boolean) {
    this.tagCatalog.phase = failed ? 'failed' : this.tagCatalog.value !== null ? 'ready' : 'idle';
  }

  async deleteTag(id: number) {
    await api.deleteTag(id);
    this.tagCatalog.invalidate();
    ++this.revision;
    if (this.tagCatalog.value) {
      this.tagCatalog.value = {
        ...this.tagCatalog.value,
        items: this.tagCatalog.value.items.filter(tag => tag.id !== id),
      };
    }
    this.items = this.items.map(link => ({ ...link, tags: link.tags.filter(tag => tag !== id) }));
    if (this.tag === id) this.tag = null;
    await this.refresh();
    await this.refreshTags();
  }

  async refreshTags() {
    await this.tagCatalog.run((signal) => api.tags(signal));
  }

  async addTag(name: string, color: TagColor) {
    const tag = await api.createTag(name, color);
    if (!this.tagsLoaded) return tag;
    this.tagCatalog.invalidate(); // an older catalog request must not hide a just-created tag
    if (!this.tags.some(t => t.id === tag.id)) this.tags = [...this.tags, tag];
    return tag;
  }

  async editTag(id: number, name: string, color: TagColor) {
    const tag = await api.updateTag(id, name, color);
    this.tagCatalog.invalidate();
    this.tags = this.tags.map(t => t.id === id ? tag : t);
    return tag;
  }

  setTag(tag: TagFilter) {
    editor.request(() => { this.tag = tag; this.expandedId = this.editingId = null; void this.load(); });
  }

  clearFilters() {
    if (editor.check?.()) { editor.request(() => this.clearFilters()); return; }
    this.query = '';
    this.kind = null;
    this.tag = null;
    clearTimeout(this.searchTimer);
    this.load();
  }

  private matchesTag(link: Link) {
    return this.tag === null || (this.tag === 'untagged' ? !link.tags.length : link.tags.includes(this.tag));
  }

  private matchesView(link: Link) {
    // Match the API's pasted short-URL search before comparing stored fields.
    let query = this.query.trim();
    const prefix = link.shortUrl.match(/^[^/]+:\/\/[^/]+\//)?.[0];
    const shortPath = (prefix && query.startsWith(prefix)) || query.startsWith('/') || query.startsWith('p/');
    if (prefix && query.startsWith(prefix)) query = query.slice(prefix.length);
    if (shortPath) {
      try { query = decodeURIComponent(query); } catch { /* Preserve malformed paths as literal searches. */ }
    }
    query = lookupKey(query.replace(/^\//, '').replace(/^p\//, ''));
    const fields = [link.slug, link.title, link.url, link.content?.name ?? link.content?.preview ?? ''];
    return (!query || fields.some(value => lookupKey(value).includes(query))) &&
      (!this.kind || this.kind === link.kind) && this.matchesTag(link);
  }
  /** Retain old rows during foreground loads and failures. */
  hasData = $state(false);
  /** Foreground load of the first page for the current filters. */
  phase = $state<ListPhase>('loading');
  /** Background work on a loaded list; only meaningful while phase is 'ready'. */
  sync = $state<SyncState>('idle');
  get loaded() { return this.hasData; }
  get loading() { return this.phase === 'loading'; }
  get failed() { return this.phase === 'failed'; }
  get loadingMore() { return this.phase === 'ready' && this.sync === 'paging'; }
  get moreFailed() { return this.phase === 'ready' && this.sync === 'pagingFailed'; }
  get refreshFailed() { return this.phase === 'ready' && this.sync === 'refreshFailed'; }
  get refreshing() { return this.phase === 'ready' && this.sync === 'refreshing'; }
  readonly overviewResource = new Resource<Overview>();
  get overview(): Overview | null { return this.overviewResource.value; }
  get overviewFailed(): boolean { return this.overviewResource.failed; }
  // Race guards: older requests must not publish over newer work.
  private refreshSeq = 0;
  get stale() { return this.loading || this.failed; }

  constructor() {
    editor.onSettle(() => {
      if (this.phase === 'ready' && this.sync === 'held') void this.refresh();
    });
  }

  interaction = $state<InteractionMode>({ mode: 'browse', expandedId: null, editingId: null });

  get expandedId(): number | null {
    return this.interaction.mode === 'browse' ? this.interaction.expandedId : null;
  }
  set expandedId(id: number | null) {
    if (id === this.expandedId) return;
    editor.request(() => {
      this.picked.clear();
      this.interaction = { mode: 'browse', expandedId: id, editingId: null };
    });
  }
  toggleExpanded(id: number) {
    this.expandedId = this.expandedId === id ? null : id;
  }
  get editingId(): number | null {
    return this.interaction.mode === 'browse' ? this.interaction.editingId : null;
  }
  set editingId(id: number | null) {
    if (id === this.editingId) return;
    editor.request(() => {
      this.picked.clear();
      if (id !== null) {
        this.interaction = { mode: 'browse', expandedId: id, editingId: id };
      } else if (this.interaction.mode === 'browse') {
        this.interaction = { mode: 'browse', expandedId: this.interaction.expandedId, editingId: null };
      }
    });
  }
  selectedId = $state<number | null>(null);
  /** Links to highlight briefly: just created or restored. */
  fresh = new SvelteSet<number>();
  /** Links being deleted, so only they animate out of the list. */
  leaving = new SvelteSet<number>();

  /** Selection mode: rows toggle a checkbox instead of opening. */
  get picking(): boolean { return this.interaction.mode === 'pick'; }
  /** Links checked for a bulk action. */
  picked = new SvelteSet<number>();
  /** A bulk request is in flight. */
  get busy(): boolean { return this.interaction.mode === 'pick' && this.interaction.busy; }

  // Race guards for query changes and local writes, independent of UI state.
  private seq = 0;
  private revision = 0;
  private ctrl: AbortController | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  reset() {
    this.ctrl?.abort();
    this.ctrl = null;
    clearTimeout(this.searchTimer);
    this.searchTimer = undefined;
    ++this.seq;
    ++this.revision;
    ++this.refreshSeq;
    this.tagCatalog.reset();
    this.overviewResource.reset();
    this.items = [];
    this.total = 0;
    this.next = null;
    this.query = '';
    this.sort = 'created';
    this.kind = null;
    this.tag = null;
    this.managingTags = false;
    this.hasData = false;
    this.phase = 'loading';
    this.sync = 'idle';
    this.interaction = { mode: 'browse', expandedId: null, editingId: null };
    this.selectedId = null;
    this.fresh.clear();
    this.leaving.clear();
    this.picked.clear();
  }

  async load() {
    this.ctrl?.abort();
    const ctrl = (this.ctrl = new AbortController());
    const seq = ++this.seq;
    const revision = this.revision;
    this.phase = 'loading';
    this.sync = 'idle';
    try {
      const res = await api.links({ q: this.query, sort: this.sort, kind: this.kind, tag: this.tag, limit: PAGE }, ctrl.signal);
      if (seq !== this.seq) return;
      if (revision !== this.revision) { void this.load(); return; }
      this.items = res.items;
      this.total = res.total;
      this.next = res.next;
      this.hasData = true;
      this.phase = 'ready';
      // Checked links the new view doesn't show would be acted on unseen.
      this.picked.clear();
      if (this.interaction.mode === 'pick') {
        this.interaction.anchor = null;
      }
      if (this.selectedId !== null && !res.items.some((l) => l.id === this.selectedId)) this.selectedId = null;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      if (seq === this.seq) this.phase = 'failed';
    }
  }

  async loadMore() {
    if (!this.next || this.loadingMore || this.stale || this.refreshing) return;
    const seq = this.seq;
    const revision = this.revision;
    this.sync = 'paging';
    let retry = false;
    try {
      const res = await api.links({ q: this.query, sort: this.sort, kind: this.kind, tag: this.tag, cursor: this.next, limit: PAGE });
      if (seq !== this.seq) return;
      if (revision !== this.revision) { retry = true; return; }
      const seen = new Set(this.items.map((l) => l.id));
      this.items = [...this.items, ...res.items.filter((l) => !seen.has(l.id))];
      this.next = res.next;
      this.total = res.total;
    } catch {
      if (seq === this.seq) this.sync = 'pagingFailed';
    } finally {
      if (seq === this.seq && this.sync === 'paging') this.sync = 'idle';
      // The sentinel may stay visible, so it will not emit another entry.
      if (retry && seq === this.seq) void this.loadMore();
    }
  }

  search(q: string) {
    editor.request(() => {
      this.query = q;
      this.ctrl?.abort(); ++this.seq;
      this.phase = 'loading';
      this.sync = 'idle';
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.load(), q ? 140 : 0);
    });
  }

  setSort(sort: Sort) {
    if (sort === this.sort) return;
    editor.request(() => { this.sort = sort; void this.load(); });
  }

  setKind(kind: LinkKind | null) {
    if (kind === this.kind) return;
    editor.request(() => { this.kind = kind; void this.load(); });
  }

  /** Rebuild the loaded range through real cursors, then publish it atomically. */
  async refresh() {
    void this.refreshOverview();
    if (!this.loaded || this.stale || this.loadingMore) return;
    const seq = this.seq, revision = this.revision, refresh = ++this.refreshSeq;
    const wanted = Math.max(PAGE, this.items.length);
    this.sync = 'refreshing';
    try {
      let cursor: string | null = null;
      let total = 0;
      const items: Link[] = [];
      do {
        const res = await api.links({ q: this.query, sort: this.sort, kind: this.kind, tag: this.tag,
          limit: Math.min(200, wanted - items.length), ...(cursor ? { cursor } : {}) });
        if (seq !== this.seq || revision !== this.revision || refresh !== this.refreshSeq) return;
        items.push(...res.items); total = res.total;
        if (res.next === cursor && cursor !== null) throw new Error('Repeated list cursor');
        cursor = res.next;
      } while (cursor && items.length < wanted);
      // Never unmount a dirty editor because a background refresh lost its row.
      if (editor.check?.() && this.editingId !== null && !items.some(l => l.id === this.editingId)) {
        this.sync = 'held';
        return;
      }
      this.items = items;
      this.total = total;
      this.next = cursor;
      this.sync = 'idle';
      const ids = new Set(items.map(l => l.id));
      for (const id of this.picked) if (!ids.has(id)) this.picked.delete(id);
      if (this.selectedId !== null && !ids.has(this.selectedId)) this.selectedId = null;
      if (this.expandedId !== null && !ids.has(this.expandedId)) this.expandedId = null;
    } catch { if (seq === this.seq && refresh === this.refreshSeq) this.sync = 'refreshFailed'; }
    finally { if (seq === this.seq && refresh === this.refreshSeq && this.sync === 'refreshing') this.sync = 'idle'; }
  }

  async refreshOverview() {
    void this.refreshTags();
    await this.overviewResource.run(() => api.overview(30));
  }

  private flash(id: number) {
    this.fresh.add(id);
    setTimeout(() => this.fresh.delete(id), 2400);
  }

  /** Put a link where the current sort would show it, if the view includes it. */
  private place(link: Link, index = 0) {
    if (this.items.some((l) => l.id === link.id)) {
      this.upsert(link);
      return;
    }
    if (!this.matchesView(link)) return;
    ++this.revision;
    const at = this.sort === 'created' && index === 0 ? 0 : Math.min(index, this.items.length);
    this.items = [...this.items.slice(0, at), link, ...this.items.slice(at)];
    this.total += 1;
  }

  upsert(link: Link, fromEditor = false) {
    ++this.revision;
    const i = this.items.findIndex((l) => l.id === link.id);
    if (i < 0) return;
    const prev = this.items[i];
    // A delayed stats/metadata response must not undo a newer saved edit.
    if (Date.parse(link.updatedAt) < Date.parse(prev.updatedAt)) return;
    if (!this.matchesView(link)) {
      // Only an acknowledged editor save may remove its dirty row from the filter.
      if (this.editingId === link.id && editor.check?.() && !fromEditor) { this.sync = 'held'; return; }
      this.items = this.items.filter(l => l.id !== link.id);
      this.total = Math.max(0, this.total - 1);
      if (this.expandedId === link.id || this.editingId === link.id) {
        this.interaction = { mode: 'browse', expandedId: null, editingId: null };
      }
      if (this.selectedId === link.id) this.selectedId = null;
      this.picked.delete(link.id);
      return;
    }
    const tags = this.tagsLoaded && !this.tagsFailed ? link.tags.filter(id => this.tagById.has(id)) : link.tags;
    this.items[i] = { ...link, tags, spark: link.spark ?? prev.spark };
  }

  async create(input: LinkInput): Promise<Link> {
    const link = await api.createLink(input);
    this.added(link);
    this.watchMeta(link);
    return link;
  }

  async createText(input: LinkInput & { text: string }): Promise<Link> {
    const link = await api.createText(input);
    this.added(link);
    return link;
  }

  async createFile(
    file: File,
    fields: FileFields,
    onProgress?: (sent: number, total: number) => void,
    signal?: AbortSignal,
    resume?: UploadResume,
    chunkSize?: number,
  ): Promise<Link> {
    const link = await api.uploadFile(file, fields, onProgress, signal, resume, chunkSize);
    this.added(link);
    return link;
  }

  private added(link: Link) {
    const filtered = !!this.query || !!this.kind || this.tag !== null || this.sort !== 'created';
    if (filtered) { this.sort = 'created'; this.clearFilters(); toasts.show(t('created.filtersCleared')); }
    else this.place(link);
    this.flash(link.id);
    this.selectedId = link.id;
    this.refreshOverview();
  }

  /** Titles are fetched in the background; pick them up when they land. */
  watchMeta(link: Link) {
    if (link.meta !== 'pending') return;
    const delays = [900, 2000, 4000, 8000];
    const poll = async (i: number) => {
      if (i >= delays.length) return;
      await new Promise((r) => setTimeout(r, delays[i]));
      try {
        const fresh = await api.link(link.id);
        this.upsert(fresh);
        if (fresh.meta === 'pending') poll(i + 1);
      } catch {
        /* deleted meanwhile */
      }
    };
    poll(0);
  }

  async update(id: number, input: LinkInput, fromEditor = false): Promise<Link> {
    const link = await api.updateLink(id, input);
    this.upsert(link, fromEditor);
    this.refreshTags();
    this.watchMeta(link);
    return link;
  }

  /** Optimistic toggle; reverts if the server says no. */
  async setEnabled(link: Link, enabled: boolean) {
    const prev = this.items.find((l) => l.id === link.id);
    if (prev) {
      const toggleable = prev.status === 'active' || prev.status === 'disabled';
      const available = (!prev.expiresAt || Date.parse(prev.expiresAt) > Date.now()) &&
        (prev.maxClicks === null || prev.clicks < prev.maxClicks);
      this.upsert({ ...prev, enabled, status: toggleable && (!enabled || available) ? (enabled ? 'active' : 'disabled') : prev.status });
    }
    try {
      const updated = await this.update(link.id, { enabled });
      toasts.show(t(enabled ? 'detail.turnedOn' : 'detail.turnedOff', { slug: '/' + updated.slug }));
    } catch (e) {
      if (prev) this.upsert(prev);
      toasts.error(errorText(e instanceof ApiError ? e.code : 'unknown'));
    }
  }

  /** Delete right away and offer undo at once; no confirmation dialog. */
  async remove(link: Link) {
    if (this.stale) return;
    if (this.editingId === link.id && editor.check?.()) { editor.request(() => { void this.remove(link); }); return; }
    ++this.revision;
    const index = this.items.findIndex((l) => l.id === link.id);
    const neighbor = this.items[index + 1] ?? this.items[index - 1] ?? null;
    this.leaving.add(link.id);
    setTimeout(() => this.leaving.delete(link.id), 400);
    this.items = this.items.filter((l) => l.id !== link.id);
    this.total = Math.max(0, this.total - 1);
    if (this.expandedId === link.id) this.expandedId = null;
    if (this.editingId === link.id) this.editingId = null;
    if (this.selectedId === link.id) this.selectedId = neighbor?.id ?? null;
    const deletion = api.deleteLink(link.id);
    // The row is already gone, so the undo is offered now; it waits for the
    // deletion to land before bringing the link back.
    const toast = toasts.show(t('detail.deleted', { slug: '/' + link.slug }), {
      action: { label: t('act.undo'), undo: true, run: () => deletion.then(() => this.restore(link, index), () => {}) },
    });
    try {
      await deletion;
    } catch (e) {
      this.place(link, index);
      // The "deleted" toast becomes the failure, where the reader is looking.
      toasts.replace(toast, errorText(e instanceof ApiError ? e.code : 'unknown'), { tone: 'error', duration: 5000 });
      return;
    }
    ++this.revision;
    // A refresh that began during the delete may have seen the old row.
    if (this.items.some(l => l.id === link.id)) {
      this.items = this.items.filter(l => l.id !== link.id);
      this.total = Math.max(0, this.total - 1);
    }
    await this.refresh();
  }

  startPicking() {
    if (this.stale) return;
    if (editor.check?.()) { editor.request(() => this.startPicking()); return; }
    this.interaction = { mode: 'pick', busy: false, anchor: null };
  }

  stopPicking() {
    this.picked.clear();
    this.interaction = { mode: 'browse', expandedId: null, editingId: null };
  }

  /** Check or uncheck a link; with range, everything from the last one clicked. */
  togglePick(id: number, range = false) {
    if (this.stale) return;
    if (!this.picking && editor.check?.()) { editor.request(() => this.togglePick(id, range)); return; }
    if (!this.picking) this.startPicking();
    if (this.interaction.mode !== 'pick') return;
    const ids = this.items.map((l) => l.id);
    const to = ids.indexOf(id);
    const from = range && this.interaction.anchor !== null ? ids.indexOf(this.interaction.anchor) : -1;
    const span = from < 0 ? [id] : ids.slice(Math.min(from, to), Math.max(from, to) + 1);
    const on = !this.picked.has(id);
    for (const x of span) {
      if (!on) this.picked.delete(x);
      else if (this.picked.size < MAX_PICK) this.picked.add(x);
    }
    this.interaction.anchor = id;
  }

  /** Check every loaded link, or none when they already are. */
  togglePickAll() {
    if (this.stale) return;
    const ids = this.items.slice(0, MAX_PICK).map((l) => l.id);
    const all = ids.length > 0 && ids.every((id) => this.picked.has(id));
    this.picked.clear();
    if (!all) for (const id of ids) this.picked.add(id);
  }

  /** Turns the checked links on or off, or deletes them with undo. */
  async bulk(action: Exclude<BulkAction, 'restore'>) {
    const targets = this.items.filter((l) => this.picked.has(l.id));
    if (!targets.length || this.busy || this.stale) return;
    if (action === 'delete' && targets.some(l => l.id === this.editingId) && editor.check?.()) {
      editor.request(() => { void this.bulk(action); });
      return;
    }
    const pick = this.interaction;
    if (pick.mode !== 'pick') return;
    pick.busy = true;
    try {
      if (action === 'delete') await this.bulkDelete(targets);
      else await this.bulkSwitch(action, targets);
    } finally {
      pick.busy = false;
    }
  }

  private async bulkSwitch(action: 'enable' | 'disable', targets: Link[]) {
    try {
      const { items } = await api.bulk(action, targets.map((l) => l.id));
      for (const l of items) this.upsert(l);
      toasts.show(
        items.length ? t(action === 'enable' ? 'bulk.turnedOn' : 'bulk.turnedOff', { n: items.length }) : t('bulk.unchanged'),
      );
    } catch (e) {
      toasts.error(errorText(e instanceof ApiError ? e.code : 'unknown'));
    }
  }

  private async bulkDelete(targets: Link[]) {
    const pick = this.interaction;
    const selected = new Set(targets.map((l) => l.id));
    const candidates = this.items.map((link, index) => ({ link, index })).filter((x) => selected.has(x.link.id));
    let result: Awaited<ReturnType<typeof api.bulk>>;
    try {
      result = await api.bulk('delete', [...selected]);
    } catch (e) {
      toasts.error(errorText(e instanceof ApiError ? e.code : 'unknown'));
      return;
    }
    const deleted = new Set(result.items.map((l) => l.id));
    const removed = candidates.filter((x) => deleted.has(x.link.id));
    ++this.revision;
    // A successful delete also confirms that skipped IDs were already absent.
    for (const id of selected) {
      this.leaving.add(id);
      setTimeout(() => this.leaving.delete(id), 400);
    }
    const before = this.items.length;
    this.items = this.items.filter((l) => !selected.has(l.id));
    this.total = Math.max(0, this.total - (before - this.items.length));
    if (this.selectedId !== null && selected.has(this.selectedId)) this.selectedId = null;
    // A slow response can arrive during a new selection or an unrelated edit.
    if (this.interaction === pick && pick.mode === 'pick') this.stopPicking();
    else if (this.interaction.mode === 'pick') {
      for (const id of selected) this.picked.delete(id);
    } else {
      this.picked.clear();
      if (this.expandedId !== null && selected.has(this.expandedId)) {
        this.interaction = { mode: 'browse', expandedId: null, editingId: null };
      }
    }
    // Report before the reconciling refresh, which may be slow or fail.
    if (!deleted.size) toasts.show(t('bulk.unchanged'));
    else {
      toasts.show(t('bulk.deleted', { n: deleted.size }), {
        action: { label: t('act.undo'), undo: true, run: () => this.bulkRestore(removed) },
      });
    }
    await this.refresh();
  }

  private async bulkRestore(removed: { link: Link; index: number }[]) {
    try {
      const { items } = await api.bulk(
        'restore',
        removed.map((x) => x.link.id),
      );
      const back = new Map(items.map((l) => [l.id, l]));
      // Ascending, so each link lands where it was.
      for (const { link, index } of removed) {
        const restored = back.get(link.id);
        if (!restored) continue;
        this.place({ ...restored, spark: link.spark }, index);
        this.flash(restored.id);
      }
      toasts.show(t('bulk.restored', { n: items.length }));
      await this.refresh();
    } catch (e) {
      toasts.error(errorText(e instanceof ApiError ? e.code : 'unknown'));
    }
  }

  async restore(link: Link, index: number) {
    try {
      const restored = await api.restoreLink(link.id);
      this.place({ ...restored, spark: link.spark }, index);
      this.flash(restored.id);
      this.selectedId = restored.id;
      toasts.show(t('detail.restored', { slug: '/' + restored.slug }));
      await this.refresh();
    } catch (e) {
      toasts.error(errorText(e instanceof ApiError ? e.code : 'unknown'));
    }
  }
}

export const links = new LinksStore();
