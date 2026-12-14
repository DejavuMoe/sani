import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, type Config, type Link } from './api';
import { AuthForm } from './auth-form.svelte';
import { editor } from './editor.svelte';
import { links } from './links.svelte';
import { Session } from './session.svelte';
import {
  clearShareError,
  canRetryUpload,
  failShare,
  isShareBusy,
  isUploadResumable,
  resetShareState,
  shareError,
  startFileUpload,
  startTextSubmit,
  updateUploadProgress,
} from './share-state';

const sampleConfig: Config = {
  version: 'v0.0.0',
  baseUrl: 'https://s.example.com',
  baseUrlSource: 'setting',
  requestOrigin: 'https://s.example.com',
  slugLength: 5,
  textSlugLength: 10,
  fileSlugLength: 10,
  fetchMeta: true,
  excludeConfusable: true,
  metaMode: 'direct',
  metaProxyConfigured: false,
  metaProxy: null,
  configSources: {
    slugLength: 'default',
    textSlugLength: 'default',
    fileSlugLength: 'default',
    excludeConfusable: 'default',
    maxFileSize: 'default',
    metaMode: 'default',
    metaProxy: 'default',
  },
  uploadChunkSize: 25_000_000,
  forwardQuery: false,
  passwordFromEnv: false,
  timezone: 'UTC',
  filesUrl: 'https://f.example.com',
  maxFileSize: 99_000_000,
  maxTextSize: 1_048_576,
};

const sampleLink: Link = {
  id: 10,
  kind: 'url',
  slug: 'abc',
  title: 'Example',
  url: 'https://example.com',
  host: 'example.com',
  shortUrl: 'https://s.example.com/abc',
  content: null,
  tags: [],
  meta: 'ok',
  icon: false,
  enabled: true,
  status: 'active',
  redirect: 302,
  clicks: 0,
  lastClickAt: null,
  expiresAt: null,
  maxClicks: null,
  password: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('ShareState machine', () => {
  it.each([
    [0, 'network', true], [503, 'http_503', true], [409, 'upload_busy', true],
    [409, 'slug_taken', false], [413, 'file_too_large', false], [400, 'upload_invalid', false],
    [400, 'password_invalid', false], [403, 'files_disabled', false], [400, 'max_clicks_invalid', false],
    [400, 'file_required', false], [409, 'upload_offset', false],
  ] as const)('classifies %s %s for retry even with a pending session', (status, code, retry) => {
    const error = new ApiError(status, code, code);
    expect(canRetryUpload(error, 'pending')).toBe(retry);
  });

  it('transitions cleanly through text submission and errors', () => {
    let s = resetShareState();
    expect(isShareBusy(s)).toBe(false);
    expect(shareError(s)).toBeNull();

    s = startTextSubmit(s);
    expect(s.kind).toBe('submittingText');
    expect(isShareBusy(s)).toBe(true);
    // Cannot start a file upload while text submission is in flight.
    const blocked = startFileUpload(s, 0, new AbortController());
    expect(blocked).toBe(s);

    s = failShare('main', 'text required', false);
    expect(isShareBusy(s)).toBe(false);
    expect(isUploadResumable(s)).toBe(false);
    expect(shareError(s)).toEqual({ field: 'main', text: 'text required' });

    // Clearing another field leaves the error intact; clearing matching field resets to idle.
    expect(clearShareError(s, 'slug')).toBe(s);
    expect(clearShareError(s, 'main')).toEqual({ kind: 'idle' });
  });

  it('tracks upload progress, controller, and resumable failure', () => {
    const controller = new AbortController();
    let s = startFileUpload(resetShareState(), 0.25, controller);
    expect(s.kind).toBe('uploading');
    expect(isShareBusy(s)).toBe(true);

    s = updateUploadProgress(s, 0.75);
    expect(s.kind === 'uploading' && s.progress).toBe(0.75);
    expect(s.kind === 'uploading' && s.controller).toBe(controller);

    s = failShare('other', 'network error', true);
    expect(isUploadResumable(s)).toBe(true);
    expect(updateUploadProgress(s, 1)).toBe(s);

    s = resetShareState();
    expect(s).toEqual({ kind: 'idle' });
    expect(isUploadResumable(s)).toBe(false);
  });
});

describe('SessionModel machine', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces config presence in ready/reauth and keeps mounted invariant', async () => {
    const sess = new Session(false);
    expect(sess.model).toEqual({ kind: 'loading' });
    expect(sess.state).toBe('loading');
    expect(sess.mounted).toBe(false);
    expect(sess.config).toBeNull();

    vi.spyOn(api, 'session').mockResolvedValueOnce({ authenticated: false, needsSetup: true });
    await sess.boot();
    expect(sess.model).toEqual({ kind: 'setup' });
    expect(sess.mounted).toBe(false);

    // Calling expire() outside ready is a no-op (cannot mount private UI behind setup).
    sess.expire();
    expect(sess.model).toEqual({ kind: 'setup' });

    sess.requireLogin();
    expect(sess.model).toEqual({ kind: 'login' });

    vi.spyOn(api, 'config').mockResolvedValueOnce(sampleConfig);
    await sess.enter();
    expect(sess.model.kind).toBe('ready');
    expect(sess.mounted).toBe(true);
    expect(sess.expired).toBe(false);
    expect(sess.config).toEqual(sampleConfig);

    sess.expire();
    expect(sess.model.kind).toBe('reauth');
    expect(sess.state).toBe('login');
    expect(sess.expired).toBe(true);
    expect(sess.mounted).toBe(true);
    expect(sess.config).toEqual(sampleConfig);

    vi.spyOn(api, 'logout').mockResolvedValueOnce(undefined);
    await sess.signOut();
    expect(sess.model).toEqual({ kind: 'login' });
    expect(sess.mounted).toBe(false);
    expect(sess.config).toBeNull();
  });

  it('transitions to offline when boot fails', async () => {
    const sess = new Session(false);
    vi.spyOn(api, 'session').mockRejectedValueOnce(new Error('offline'));
    await sess.boot();
    expect(sess.model).toEqual({ kind: 'offline' });
    expect(sess.mounted).toBe(false);
  });

  it('returns to login when the session expires between session and config', async () => {
    const sess = new Session(false);
    vi.spyOn(api, 'session').mockResolvedValueOnce({ authenticated: true, needsSetup: false });
    vi.spyOn(api, 'config').mockRejectedValueOnce(new ApiError(401, 'unauthorized', 'expired'));
    await sess.boot();
    expect(sess.model).toEqual({ kind: 'login' });
    expect(sess.mounted).toBe(false);
  });
});

describe('InteractionMode machine', () => {
  beforeEach(() => {
    editor.pending = null;
    editor.leave();
    links.reset();
    links.items = [sampleLink, { ...sampleLink, id: 11, slug: 'def' }, { ...sampleLink, id: 12, slug: 'ghi' }];
    links.total = 3;
    links.hasData = true;
    links.phase = 'ready';
  });

  it('enforces editingId => expandedId === editingId and mutual exclusion with pick mode', () => {
    links.editingId = 10;
    expect(links.interaction).toEqual({ mode: 'browse', expandedId: 10, editingId: 10 });
    expect(links.expandedId).toBe(10);
    expect(links.editingId).toBe(10);

    links.startPicking();
    expect(links.interaction).toEqual({ mode: 'pick', busy: false, anchor: null });
    expect(links.picking).toBe(true);
    expect(links.expandedId).toBeNull();
    expect(links.editingId).toBeNull();

    links.togglePick(10);
    links.togglePick(12, true);
    expect([...links.picked].sort((a, b) => a - b)).toEqual([10, 11, 12]);
    expect(links.interaction).toEqual({ mode: 'pick', busy: false, anchor: 12 });

    links.stopPicking();
    expect(links.interaction).toEqual({ mode: 'browse', expandedId: null, editingId: null });
    expect(links.picked.size).toBe(0);
    expect(links.busy).toBe(false);
  });
});

describe('AuthForm machine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('prevents double submits and counts down rate-limit locks to idle', () => {
    const form = new AuthForm<'code' | 'other'>();
    expect(form.state).toEqual({ kind: 'idle' });
    expect(form.beginSubmit()).toBe(true);
    expect(form.busy).toBe(true);
    expect(form.beginSubmit()).toBe(false);

    form.fail('code', 'invalid code');
    expect(form.busy).toBe(false);
    expect(form.error).toEqual({ field: 'code', text: 'invalid code' });

    expect(form.beginSubmit()).toBe(true);
    form.rateLimit(3);
    expect(form.locked).toBe(true);
    expect(form.wait).toBe(3);
    expect(form.beginSubmit()).toBe(false);
    expect(form.error?.field).toBe('other');

    vi.advanceTimersByTime(1000);
    expect(form.wait).toBe(2);

    vi.advanceTimersByTime(2000);
    expect(form.state).toEqual({ kind: 'idle' });
    expect(form.locked).toBe(false);
    expect(form.error).toBeNull();

    form.destroy();
  });

  it('drops an error once its field is edited, but not a rate limit', () => {
    const form = new AuthForm<'password' | 'confirm' | 'other'>();
    form.fail('confirm', 'mismatch');
    form.edited('password');
    expect(form.error).toEqual({ field: 'confirm', text: 'mismatch' });
    form.edited('confirm', 'other');
    expect(form.state).toEqual({ kind: 'idle' });

    form.rateLimit(2);
    form.edited('password', 'confirm', 'other');
    expect(form.locked).toBe(true);
    form.destroy();
  });
});
