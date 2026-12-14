import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Link } from './api';
import { links } from './links.svelte';
import { editor } from './editor.svelte';
import { toasts } from './toast.svelte';

vi.mock('./api', async (original) => ({
  ...await original<typeof import('./api')>(),
  api: Object.fromEntries(['links', 'updateLink', 'deleteLink', 'restoreLink', 'bulk', 'createLink', 'tags', 'overview', 'createTag', 'deleteTag'].map(name => [name, vi.fn()])),
}));
vi.mock('./toast.svelte', () => ({ toasts: { show: vi.fn(), error: vi.fn(), dismiss: vi.fn(), replace: vi.fn() } }));
vi.mock('./i18n.svelte', () => ({ t: (key: string) => key, errorText: (key: string) => key }));

const old: Link = {
  id: 1, kind: 'url', slug: 'old', title: 'Before', url: 'https://example.com', host: 'example.com',
  shortUrl: 'http://localhost/old', content: null, tags: [1], meta: 'manual', icon: false,
  enabled: true, status: 'active', redirect: 302, clicks: 0, lastClickAt: null, expiresAt: null, maxClicks: null, password: null,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};
const fresh = { ...old, title: 'Saved', updatedAt: '2026-01-02T00:00:00Z' };
const list = (items: Link[]) => ({ items, total: items.length, next: null });
function held<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

let guardToken: symbol | undefined;
function registerDirty() {
  guardToken = editor.register({ check: () => true, save: async () => false, discard: () => {} });
}

beforeEach(() => {
  vi.resetAllMocks();
  links.sync = 'idle';
  editor.pending = null;
  editor.leave();
  links.editingId = links.expandedId = null;
  links.tagsLoaded = links.tagsFailed = false;
  links.items = [{ ...old }];
  links.total = 1;
  links.hasData = true;
  links.phase = 'ready';
  links.query = '';
  links.kind = links.tag = null;
  links.sort = 'created';
  links.next = null;
  links.stopPicking();
  vi.mocked(api.tags).mockResolvedValue({ items: [], total: 0, untagged: 0 });
  vi.mocked(api.overview).mockResolvedValue({ links: 0, clicks: 0, today: 0, days: [] });
});

describe('lists racing local writes', () => {
  it.each(['expandedId', 'editingId'] as const)('opening another row via %s drops old bulk targets', async key => {
    links.items = [old, { ...old, id: 2 }];
    links.togglePick(old.id);
    links[key] = 2;
    expect(links.picking).toBe(false);
    expect(links.picked.size).toBe(0);
    await links.bulk('delete');
    expect(api.bulk).not.toHaveBeenCalled();
  });

  it('collapses the edited row on discard without a second pending action', () => {
    links.editingId = old.id;
    registerDirty();
    links.toggleExpanded(old.id);
    expect(links.editingId).toBe(old.id);
    expect(editor.pending).not.toBeNull();
    editor.leave();
    expect(links.expandedId).toBeNull();
    expect(links.editingId).toBeNull();
  });

  it('does not publish a single new tag as the initial catalog', async () => {
    const first = { id: 1, name: 'old', color: 'blue', count: 1 } as const;
    const added = { ...first, id: 2, name: 'new', count: 0 };
    const catalog = held<Awaited<ReturnType<typeof api.tags>>>();
    vi.mocked(api.tags).mockReturnValueOnce(catalog.promise);
    vi.mocked(api.createTag).mockResolvedValue(added);
    const load = links.refreshTags();
    await links.addTag(added.name, added.color);
    expect(links.tagsLoaded).toBe(false);
    catalog.resolve({ items: [first, added], total: 1, untagged: 0 });
    await load;
    expect(links.tags).toEqual([first, added]);
    expect(links.allCount).toBe(1);
  });

  it.each(['expand', 'edit', 'pick'] as const)('a late bulk deletion preserves a new %s on another row', async mode => {
    const other = { ...old, id: 2, slug: 'other' };
    links.items = [old, other];
    links.total = 2;
    const deletion = held<{ items: Link[] }>();
    vi.mocked(api.bulk).mockReturnValueOnce(deletion.promise);
    vi.mocked(api.links).mockResolvedValue(list([other]));
    links.togglePick(old.id);
    const pending = links.bulk('delete');
    links.stopPicking();
    if (mode === 'pick') links.togglePick(other.id);
    else if (mode === 'expand') links.expandedId = other.id;
    else {
      links.editingId = other.id;
      registerDirty();
    }
    deletion.resolve({ items: [old] });
    await pending;
    expect(links.items).toEqual([other]);
    expect([...links.picked]).toEqual(mode === 'pick' ? [other.id] : []);
    expect(links.expandedId).toBe(mode === 'pick' ? null : other.id);
    expect(links.editingId).toBe(mode === 'edit' ? other.id : null);
    expect(editor.pending).toBeNull();
  });

  it.each(['refresh', 'load', 'tag-filter'] as const)('%s cannot undo a saved edit', async (mode) => {
    const response = held<ReturnType<typeof list>>();
    if (mode === 'tag-filter') links.tag = 1;
    vi.mocked(api.links).mockReturnValueOnce(response.promise).mockResolvedValue(list([{ ...fresh, clicks: 17 }]));
    const pending = mode === 'load' ? links.load() : links.refresh();
    vi.mocked(api.updateLink).mockResolvedValue(fresh);
    await links.update(1, { title: fresh.title });
    response.resolve(list([old]));
    await pending;
    await vi.waitFor(() => {
      expect(links.items[0].title).toBe('Saved');
      expect(links.loading).toBe(false);
    });
    expect(api.links).toHaveBeenCalledTimes(mode === 'load' ? 2 : 1);
    expect(links.items[0].clicks).toBe(mode === 'load' ? 17 : 0);
  });

  it.each(['single', 'bulk'] as const)('a stale refresh cannot resurrect a %s deletion', async (mode) => {
    const response = held<ReturnType<typeof list>>();
    vi.mocked(api.links).mockReturnValueOnce(response.promise).mockResolvedValue(list([]));
    const pending = links.refresh();
    if (mode === 'single') await links.remove(old);
    else {
      links.startPicking();
      links.picked.add(old.id);
      vi.mocked(api.bulk).mockResolvedValue({ items: [old] });
      await links.bulk('delete');
    }
    response.resolve(list([old]));
    await pending;
    expect(links.items).toEqual([]);
    expect(links.total).toBe(0);
  });

  it.each(['created', 'clicks', 'visited'] as const)('reconciles a refresh during an in-flight deletion sorted by %s', async (sort) => {
    links.sort = sort;
    const deletion = held<void>();
    vi.mocked(api.deleteLink).mockReturnValue(deletion.promise);
    const pending = links.remove(old);
    vi.mocked(api.links).mockResolvedValueOnce(list([old])).mockResolvedValue(list([]));
    await links.refresh();
    deletion.resolve();
    await pending;
    expect(links.items).toEqual([]);
    expect(links.total).toBe(0);
  });

  it('retries a stale page after a local write without needing another intersection event', async () => {
    links.next = 'next-page';
    const response = held<ReturnType<typeof list>>();
    const next = { ...old, id: 3, slug: 'next' };
    vi.mocked(api.links).mockReturnValueOnce(response.promise).mockResolvedValue({ ...list([next]), total: 3 });
    const pending = links.loadMore();
    vi.mocked(api.createLink).mockResolvedValue({ ...fresh, id: 2, slug: 'new' });
    await links.create({ url: fresh.url });
    response.resolve(list([old]));
    await pending;
    await vi.waitFor(() => {
      expect(links.items.map(link => link.id)).toEqual([2, 1, 3]);
      expect(links.total).toBe(3);
      expect(links.next).toBe(null);
      expect(links.loadingMore).toBe(false);
    });
    expect(api.links).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.links).mock.calls[1][0]?.cursor).toBe('next-page');
  });

  it('does not retry an old page after the query changes', async () => {
    links.next = 'old-page';
    const response = held<ReturnType<typeof list>>();
    vi.mocked(api.links).mockReturnValueOnce(response.promise).mockResolvedValue(list([fresh]));
    const pending = links.loadMore();
    links.query = 'Saved';
    await links.load();
    links.upsert(fresh);
    response.resolve(list([old]));
    await pending;
    expect(api.links).toHaveBeenCalledTimes(2);
    expect(links.items).toEqual([fresh]);
    expect(links.next).toBe(null);
  });

  it('does not subtract a bulk deletion twice when a refresh already saw its commit', async () => {
    const other = { ...old, id: 2, slug: 'other' };
    links.items = [old, other];
    links.total = 2;
    links.sort = 'clicks';
    links.startPicking();
    links.picked.add(old.id);
    const response = held<{ items: Link[] }>();
    vi.mocked(api.bulk).mockReturnValue(response.promise);
    const pending = links.bulk('delete');
    vi.mocked(api.links).mockResolvedValueOnce(list([other])).mockRejectedValue(new Error('offline'));
    await links.refresh();
    response.resolve({ items: [old] });
    await pending;
    expect(links.refreshFailed).toBe(true);
    expect(links.items).toEqual([other]);
    expect(links.total).toBe(1);
  });

  it.each([true, false])('removes already-deleted rows if the refresh fails (request changed a row: %s)', async changed => {
    const absent = { ...old, id: 2, slug: 'absent' };
    links.items = [old, absent];
    links.total = 2;
    links.startPicking();
    links.togglePickAll();
    links.selectedId = absent.id;
    vi.mocked(api.bulk).mockResolvedValue({ items: changed ? [old] : [] });
    vi.mocked(api.links).mockRejectedValue(new Error('offline'));

    await links.bulk('delete');

    expect(links.refreshFailed).toBe(true);
    expect(links.items).toEqual([]);
    expect(links.total).toBe(0);
    expect(links.selectedId).toBeNull();
    if (changed) {
      const action = vi.mocked(toasts.show).mock.lastCall?.[1]?.action;
      expect(action).toBeDefined();
      await action!.run();
      expect(api.bulk).toHaveBeenLastCalledWith('restore', [old.id]);
    } else {
      expect(toasts.show).toHaveBeenCalledWith('bulk.unchanged');
    }
  });

  it('does not count a restoration twice when a refresh already saw its commit', async () => {
    const other = { ...old, id: 2, slug: 'other' };
    links.items = [other];
    links.sort = 'visited';
    const response = held<Link>();
    vi.mocked(api.restoreLink).mockReturnValue(response.promise);
    const pending = links.restore(old, 0);
    vi.mocked(api.links).mockResolvedValue(list([old, other]));
    await links.refresh();
    response.resolve(old);
    await pending;
    expect(links.items).toEqual([old, other]);
    expect(links.total).toBe(2);
  });
});


describe('management state recovery', () => {
  it.each([false, true])('distinguishes foreground failure with hasData=%s', async hasData => {
    links.hasData = hasData;
    links.sync = 'held';
    const response = held<ReturnType<typeof list>>();
    vi.mocked(api.links).mockReturnValueOnce(response.promise);
    const pending = links.load();
    expect(links.phase).toBe('loading');
    expect(links.sync).toBe('idle');
    expect(links.loaded).toBe(hasData);
    response.resolve(list([old]));
    await pending;
    expect(links.phase).toBe('ready');
    expect(links.loaded).toBe(true);
    links.hasData = hasData;
    vi.mocked(api.links).mockRejectedValueOnce(new Error('offline'));
    await links.load();
    expect(links.phase).toBe('failed');
    expect(links.failed).toBe(true);
    expect(links.stale).toBe(true);
    expect(links.loaded).toBe(hasData);
  });

  it('clears a failed page after refreshing its cursors', async () => {
    links.next = 'old-cursor';
    vi.mocked(api.links).mockRejectedValueOnce(new Error('offline'));
    await links.loadMore();
    expect(links.sync).toBe('pagingFailed');
    vi.mocked(api.links).mockResolvedValueOnce(list([fresh]));
    await links.refresh();
    expect(links.sync).toBe('idle');
    expect(links.moreFailed).toBe(false);
    expect(links.next).toBeNull();
  });

  it.each(['clean', 'closed', 'saved', 'discarded'] as const)('refreshes a held list once after the editor is %s', async how => {
    links.expandedId = old.id;
    links.editingId = old.id;
    let dirty = true;
    const token = editor.register({ check: () => dirty, save: async () => { dirty = false; return true; }, discard: () => {} });
    vi.mocked(api.links).mockResolvedValue(list([]));
    await links.refresh();
    expect(links.sync).toBe('held');
    expect(links.refreshFailed).toBe(false);
    expect(links.items).toEqual([old]);
    expect(api.links).toHaveBeenCalledTimes(1);
    if (how === 'clean') { dirty = false; editor.settle(); }
    else if (how === 'closed') editor.unregister(token);
    else if (how === 'saved') await editor.save();
    else editor.leave();
    editor.settle();
    await vi.waitFor(() => expect(links.sync).toBe('idle'));
    expect(api.links).toHaveBeenCalledTimes(2);
    expect(links.items).toEqual([]);
  });

  it.each([
    { status: 'expired', expiresAt: '2000-01-01T00:00:00Z' },
    { status: 'exhausted', clicks: 5, maxClicks: 5 },
    { status: 'disabled', expiresAt: '2000-01-01T00:00:00Z' },
    { status: 'disabled', clicks: 5, maxClicks: 5 },
    { status: 'disabled' },
  ] as const)('does not optimistically activate an unavailable link: %j', async fields => {
    const link = { ...old, ...fields, enabled: false };
    links.items = [link];
    const response = held<Link>();
    vi.mocked(api.updateLink).mockReturnValueOnce(response.promise);
    const pending = links.setEnabled(link, true);
    expect(links.items[0].enabled).toBe(true);
    expect(links.items[0].status).toBe(Object.keys(fields).length === 1 ? 'active' : fields.status);
    response.resolve({ ...link, enabled: true });
    await pending;
    expect(links.items[0].status).toBe(fields.status);
  });

  for (const kind of ['url', 'text', 'file'] as const) {
    it.each(['审计', 'café'])('keeps %s ' + kind + ' results through updates and failed deletion', async slug => {
      const link = { ...old, kind, slug, shortUrl: `http://localhost/${kind === 'url' ? '' : 'p/'}${slug}` };
      links.items = [link];
      links.query = new URL(link.shortUrl).href;
      const updated = { ...link, clicks: 1 };
      links.upsert(updated);
      expect(links.items).toEqual([updated]);
      expect(links.total).toBe(1);
      vi.mocked(api.deleteLink).mockRejectedValue(new Error('offline'));
      await links.remove(updated);
      expect(links.items).toEqual([updated]);
      expect(links.total).toBe(1);
      links.query = new URL(link.shortUrl).pathname;
      links.upsert({ ...updated, clicks: 2 });
      expect(links.items).toHaveLength(1);
      expect(links.items[0].clicks).toBe(2);
      if (kind !== 'url') {
        links.query = new URL(link.shortUrl).pathname.slice(1);
        links.upsert({ ...updated, clicks: 3 });
        expect(links.items).toHaveLength(1);
        expect(links.items[0].clicks).toBe(3);
      }
    });
  }

  it.each([
    ['external URL', 'https://destination.invalid/caf%C3%A9'],
    ['literal search', '%C3%A9'],
    ['single decode', 'http://localhost/%25C3%25A9'],
    ['malformed escape', 'http://localhost/%GG'],
    ['invalid UTF8', 'http://localhost/%FF'],
  ])('preserves %s during local reconciliation', (_name, query) => {
    const link = { ...old, url: 'https://destination.invalid/caf%C3%A9', title: 'Literal %C3%A9 %GG %FF' };
    links.query = query;
    links.upsert(link);
    expect(links.items).toEqual([link]);
    expect(links.total).toBe(1);
  });

  it('keeps cancelled selection outside the picked set and protects the draft from deletion', async () => {
    links.expandedId = old.id; links.editingId = old.id;
    registerDirty();
    links.togglePick(old.id);
    expect(editor.pending).not.toBeNull();
    editor.pending = null;
    expect(links.picking).toBe(false);
    expect([...links.picked]).toEqual([]);
    await links.remove(old);
    expect(api.deleteLink).not.toHaveBeenCalled();
    expect(editor.pending).not.toBeNull();
    expect(links.items).toEqual([old]);
  });

  it('resumes the complete selection action once after discarding the draft', () => {
    links.expandedId = old.id; links.editingId = old.id;
    registerDirty();
    links.togglePick(old.id);
    expect([...links.picked]).toEqual([]);
    editor.leave();
    expect(links.picking).toBe(true);
    expect([...links.picked]).toEqual([old.id]);
    links.togglePick(old.id);
    expect([...links.picked]).toEqual([]);
  });

  it('guards bulk deletion of a dirty editor even with an existing picked ID', async () => {
    links.expandedId = old.id; links.editingId = old.id;
    registerDirty();
    links.picked.add(old.id);
    vi.mocked(api.bulk).mockResolvedValue({ items: [old] });
    vi.mocked(api.links).mockResolvedValue(list([]));
    await links.bulk('delete');
    expect(api.bulk).not.toHaveBeenCalled();
    expect(editor.pending).not.toBeNull();
    expect(links.items).toEqual([old]);
  });

  it.each(['/old', 'http://localhost/old', ' /p/old '])('restores a failed deletion in the %s search', async query => {
    links.query = query;
    vi.mocked(api.deleteLink).mockRejectedValue(new Error('offline'));
    await links.remove(old);
    expect(links.items).toEqual([old]);
    expect(links.total).toBe(1);
  });

  it('removes an edited last search match and its count immediately', async () => {
    links.query = 'Before';
    links.expandedId = old.id; links.editingId = old.id;
    registerDirty();
    editor.setBusy(guardToken!, true);
    vi.mocked(api.updateLink).mockResolvedValue(fresh);
    await links.update(old.id, { title: fresh.title }, true);
    expect(links.items).toEqual([]);
    expect(links.total).toBe(0);
    expect(links.expandedId).toBeNull();
    expect(links.editingId).toBeNull();
  });

  it('retains a dirty search result during an unrelated metadata update', () => {
    links.query = 'Before';
    links.expandedId = old.id; links.editingId = old.id;
    registerDirty();
    links.upsert(fresh);
    expect(links.items).toEqual([old]);
    expect(links.total).toBe(1);
    expect(links.sync).toBe('held');
  });

  it('preserves a dirty editor while a tag request or save is pending', () => {
    links.query = 'Before';
    links.expandedId = old.id; links.editingId = old.id;
    registerDirty();
    editor.setBusy(guardToken!, true);
    links.upsert(fresh);
    expect(links.items).toEqual([old]);
    expect(links.total).toBe(1);
    expect(links.editingId).toBe(old.id);
    expect(links.sync).toBe('held');
  });

  it.each(['https://short.example:443', 'http://short.example:80', 'https://例子.test'])('preserves the exact short origin %s during reconciliation', async origin => {
    const link = { ...old, shortUrl: `${origin}/old` };
    links.items = [link];
    links.query = link.shortUrl;
    links.upsert({ ...link, clicks: 1 });
    expect(links.items).toHaveLength(1);
    vi.mocked(api.deleteLink).mockRejectedValue(new Error('offline'));
    await links.remove(link);
    expect(links.items).toHaveLength(1);
    expect(links.total).toBe(1);
  });

  it('keeps normalized Unicode matches and treats wildcard characters literally', () => {
    links.query = 'e\u0301';
    links.upsert({ ...fresh, title: 'ÉCLAIR' });
    expect(links.items).toHaveLength(1);
    links.query = '%';
    links.upsert({ ...fresh, title: 'Nothing matches' });
    expect(links.items).toEqual([]);
    expect(links.total).toBe(0);
  });

  it('keeps a text first-line match after an unrelated edit', () => {
    links.query = 'first line';
    const text = { ...fresh, kind: 'text' as const, url: '', content: { format: 'plain' as const, preview: 'The first line', lines: 2, size: 20, rawUrl: null } };
    links.upsert(text);
    expect(links.items).toEqual([text]);
    expect(links.total).toBe(1);
  });

  it.each([['οσ', 'ΟΣ'], ['ib', 'İB']])('follows server case normalization for %s', (query, title) => {
    links.query = query;
    links.upsert({ ...fresh, title });
    expect(links.items).toHaveLength(1);
    expect(links.total).toBe(1);
  });

  it('protects a dirty row from background removal and explicit deletion', async () => {
    links.tag = 1; links.expandedId = 1; links.editingId = 1;
    registerDirty();
    links.upsert({...fresh,tags:[]});
    expect(links.items).toHaveLength(1);expect(links.sync).toBe('held');
    vi.mocked(api.links).mockResolvedValue(list([]));
    await links.refresh();expect(links.items).toHaveLength(1);
    await links.remove(old);expect(api.deleteLink).not.toHaveBeenCalled();expect(editor.pending).not.toBeNull();
    editor.leave();await vi.waitFor(() => expect(api.deleteLink).toHaveBeenCalledWith(1));
  });
  it('refreshes every loaded cursor page while keeping selection under a tag filter', async () => {
    const items = Array.from({length:230},(_,i)=>({...old,id:i+1,slug:`item-${i}`}));
    links.items=items; links.total=250; links.next='old-cursor'; links.tag=1;
    links.startPicking(); links.picked.add(220);
    vi.mocked(api.links).mockResolvedValueOnce({items:items.slice(0,200),total:250,next:'page-2'})
      .mockResolvedValueOnce({items:items.slice(200),total:250,next:'page-3'});
    await links.refresh();
    expect(links.items).toHaveLength(230); expect([...links.picked]).toEqual([220]);
    expect(api.links).toHaveBeenLastCalledWith(expect.objectContaining({tag:1,cursor:'page-2',limit:30}));
    expect(links.next).toBe('page-3');
  });
  it('keeps all old pages when a refresh fails midway and retries without losing selection', async () => {
    links.items=Array.from({length:210},(_,i)=>({...old,id:i+1}));
    const saved=links.items; links.startPicking();links.picked.add(200);
    vi.mocked(api.links).mockResolvedValueOnce({items:saved.slice(0,200),total:210,next:'second'}).mockRejectedValueOnce(new Error('offline'));
    await links.refresh(); expect(links.refreshFailed).toBe(true);expect(links.items).toEqual(saved);expect(links.picked.has(200)).toBe(true);
    vi.mocked(api.links).mockResolvedValue({items:[old],total:1,next:null});
    await links.refresh();expect(links.refreshFailed).toBe(false);expect(links.picked.size).toBe(0);
  });
  it('query failures block stale bulk writes and next-page failures keep the cursor for retry', async () => {
    links.startPicking();links.picked.add(1);
    vi.mocked(api.links).mockRejectedValueOnce(new Error('offline'));
    await links.load();await links.bulk('delete');expect(api.bulk).not.toHaveBeenCalled();expect(links.failed).toBe(true);
    vi.mocked(api.links).mockResolvedValueOnce({items:[old],total:2,next:'page-2'});
    await links.load();expect(links.failed).toBe(false);
    vi.mocked(api.links).mockRejectedValueOnce(new Error('offline'));
    await links.loadMore();expect(links.moreFailed).toBe(true);expect(links.next).toBe('page-2');expect(links.items).toHaveLength(1);
    vi.mocked(api.links).mockResolvedValueOnce({items:[{...old,id:2}],total:2,next:null});
    await links.loadMore();expect(links.moreFailed).toBe(false);expect(links.items).toHaveLength(2);
  });
  it('failed tag deletion leaves associations and filters unchanged', async () => {
    links.tag=1;links.kind='url';links.query='old';
    links.tags=[{id:1,name:'tag',color:'blue',count:1}];
    vi.mocked(api.deleteTag).mockRejectedValueOnce(new Error('offline'));
    await expect(links.deleteTag(1)).rejects.toThrow('offline');
    expect(links.tag).toBe(1);expect(links.items[0].tags).toEqual([1]);expect(links.tags).toHaveLength(1);
    vi.mocked(api.deleteTag).mockResolvedValueOnce();
    vi.mocked(api.links).mockResolvedValueOnce(list([{...old,tags:[]}])) ;
    await links.deleteTag(1);expect(links.tag).toBeNull();expect(links.kind).toBe('url');expect(links.query).toBe('old');expect(links.items[0].tags).toEqual([]);
  });

  it('reset() clears all state, filters, tags, selection and ignores in-flight responses', async () => {
    const pending = held<ReturnType<typeof list>>();
    vi.mocked(api.links).mockReturnValueOnce(pending.promise);
    const loading = links.load();
    links.query = 'abc';
    links.kind = 'url';
    links.tag = 1;
    links.sort = 'clicks';
    links.tags = [{ id: 1, name: 'tag', color: 'blue', count: 1 }];
    links.tagsLoaded = true;
    links.expandedId = old.id;
    links.selectedId = old.id;
    links.startPicking();
    links.picked.add(old.id);
    links.overviewResource.value = { links: 1, clicks: 2, today: 1, days: [] };

    links.reset();
    expect(links.items).toEqual([]);
    expect(links.total).toBe(0);
    expect(links.next).toBeNull();
    expect(links.hasData).toBe(false);
    expect(links.phase).toBe('loading');
    expect(links.sync).toBe('idle');
    expect(links.query).toBe('');
    expect(links.kind).toBeNull();
    expect(links.tag).toBeNull();
    expect(links.sort).toBe('created');
    expect(links.tags).toEqual([]);
    expect(links.tagsLoaded).toBe(false);
    expect(links.expandedId).toBeNull();
    expect(links.editingId).toBeNull();
    expect(links.selectedId).toBeNull();
    expect(links.picking).toBe(false);
    expect(links.picked.size).toBe(0);
    expect(links.overview).toBeNull();

    pending.resolve(list([old]));
    await loading;
    expect(links.items).toEqual([]);
    expect(links.hasData).toBe(false);
  });
});

describe('undo after deleting', () => {
  it('offers undo before the server answers and restores once the deletion lands', async () => {
    const deletion = held<void>();
    vi.mocked(api.deleteLink).mockReturnValue(deletion.promise);
    vi.mocked(api.restoreLink).mockResolvedValue(old);
    vi.mocked(api.links).mockResolvedValue(list([]));
    const pending = links.remove(old);

    expect(links.items).toEqual([]);
    expect(toasts.show).toHaveBeenCalledWith('detail.deleted', expect.objectContaining({ action: expect.objectContaining({ undo: true }) }));
    const undone = vi.mocked(toasts.show).mock.lastCall![1]!.action!.run();
    expect(api.restoreLink).not.toHaveBeenCalled();

    vi.mocked(api.links).mockResolvedValue(list([old]));
    deletion.resolve();
    await pending;
    await undone;
    expect(api.restoreLink).toHaveBeenCalledWith(old.id);
    expect(links.items).toEqual([old]);
    expect(links.selectedId).toBe(old.id);
  });

  it('turns the undo toast into the failure and puts the row back when the deletion fails', async () => {
    vi.mocked(toasts.show).mockReturnValue(7);
    vi.mocked(api.deleteLink).mockRejectedValue(new Error('offline'));
    await links.remove(old);

    // One toast, in place: no undo left to offer, and no second message.
    expect(toasts.replace).toHaveBeenCalledWith(7, expect.any(String), expect.objectContaining({ tone: 'error' }));
    expect(vi.mocked(toasts.replace).mock.lastCall![2]).not.toHaveProperty('action');
    expect(toasts.error).not.toHaveBeenCalled();
    expect(links.items).toEqual([old]);
    expect(links.total).toBe(1);
  });

  it('reports a bulk deletion before the reconciling refresh finishes', async () => {
    const refresh = held<ReturnType<typeof list>>();
    links.startPicking();
    links.picked.add(old.id);
    vi.mocked(api.bulk).mockResolvedValue({ items: [old] });
    vi.mocked(api.links).mockReturnValue(refresh.promise);
    const pending = links.bulk('delete');

    await vi.waitFor(() => expect(toasts.show).toHaveBeenCalledWith('bulk.deleted', expect.anything()));
    refresh.resolve(list([]));
    await pending;
    expect(links.items).toEqual([]);
  });
});
