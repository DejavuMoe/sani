import { describe, expect, it } from 'vitest';
import type { Config } from './api';
import { ConfigSaves, formFields, mergeSaved } from './settings-merge';

const config: Config = {
  version: 'v0.0.0',
  baseUrl: 'http://127.0.0.1:8080',
  baseUrlSource: 'request',
  requestOrigin: 'http://127.0.0.1:8080',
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
  filesUrl: null,
  maxFileSize: 99_000_000,
  maxTextSize: 1_048_576,
};

const proxy = { scheme: 'socks5', host: 'proxy.example', port: 1080, auth: false, username: '', passwordSet: false } as const;

/** What the server sent back for a save: the whole config as it stood then. */
function reply(patch: Partial<Config>, sources: Partial<Config['configSources']> = {}): Config {
  return { ...config, ...patch, configSources: { ...config.configSources, ...sources } };
}

describe('mergeSaved', () => {
  it('takes only the domain from a domain reply', () => {
    // A newer defaults save already landed; the domain reply predates it.
    const screen = reply({ slugLength: 8, excludeConfusable: false }, { slugLength: 'settings' });
    const merged = mergeSaved(screen, reply({ baseUrl: 'https://s.example', baseUrlSource: 'setting' }), 'domain');
    expect(merged).toEqual({ ...screen, baseUrl: 'https://s.example', baseUrlSource: 'setting' });
  });

  it('takes only the creation defaults and their sources from a defaults reply', () => {
    const screen = reply({ baseUrl: 'https://s.example', baseUrlSource: 'setting', metaMode: 'proxy', metaProxy: proxy, metaProxyConfigured: true });
    const saved = reply(
      { slugLength: 7, textSlugLength: 12, fileSlugLength: 14, excludeConfusable: false, maxFileSize: 5_000_000 },
      { slugLength: 'settings', textSlugLength: 'settings', fileSlugLength: 'settings', excludeConfusable: 'settings', maxFileSize: 'settings' },
    );
    expect(mergeSaved(screen, saved, 'defaults')).toEqual({
      ...screen,
      slugLength: 7,
      textSlugLength: 12,
      fileSlugLength: 14,
      excludeConfusable: false,
      maxFileSize: 5_000_000,
      configSources: saved.configSources,
    });
  });

  it('takes only the metadata settings and their sources from a metadata reply', () => {
    const screen = reply({ baseUrl: 'https://s.example', baseUrlSource: 'setting', textSlugLength: 12 }, { textSlugLength: 'settings' });
    const saved = reply({ metaMode: 'proxy', metaProxy: proxy, metaProxyConfigured: true, fetchMeta: true }, { metaMode: 'settings', metaProxy: 'settings' });
    expect(mergeSaved(screen, saved, 'metadata')).toEqual({
      ...screen,
      metaMode: 'proxy',
      metaProxy: proxy,
      metaProxyConfigured: true,
      fetchMeta: true,
      configSources: { ...screen.configSources, metaMode: 'settings', metaProxy: 'settings' },
    });
  });

  it('changes neither the config on screen nor the reply', () => {
    const screen = reply({ slugLength: 8 });
    const saved = reply({ baseUrl: 'https://s.example', baseUrlSource: 'setting' }, { slugLength: 'env' });
    const before = structuredClone([screen, saved]);
    const merged = mergeSaved(screen, saved, 'defaults');
    expect([screen, saved]).toEqual(before);
    expect(merged).not.toBe(screen);
    expect(merged.configSources).not.toBe(screen.configSources);
  });

  it('uses the reply whole when no config is on screen', () => {
    const saved = reply({ baseUrl: 'https://s.example', baseUrlSource: 'setting' });
    expect(mergeSaved(null, saved, 'domain')).toEqual(saved);
  });

  it('gives each saved field to exactly one form', () => {
    const all = Object.values(formFields).flat();
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('ConfigSaves', () => {
  it('drops a reply that arrives after a newer save of the same form', () => {
    const saves = new ConfigSaves();
    const first = saves.begin('domain');
    const second = saves.begin('domain');
    expect(first.current).toBe(false);
    expect(second.current).toBe(true);
    const screen = second.merge(config, reply({ baseUrl: 'https://new.example', baseUrlSource: 'setting' }))!;
    expect(screen.baseUrl).toBe('https://new.example');
    // The older reply comes in last; it must not put the old domain back.
    expect(first.merge(screen, reply({ baseUrl: 'https://old.example', baseUrlSource: 'setting' }))).toBeNull();
  });

  it('lets replies to different forms settle in any order', () => {
    const saves = new ConfigSaves();
    const domain = saves.begin('domain');
    const defaults = saves.begin('defaults');
    const metadata = saves.begin('metadata');
    expect([domain.current, defaults.current, metadata.current]).toEqual([true, true, true]);
    // Replies come back newest first, each a snapshot from when it was saved.
    let screen = metadata.merge(config, reply({ metaMode: 'off', slugLength: 9, baseUrl: 'https://s.example', baseUrlSource: 'setting' }, { metaMode: 'settings' }))!;
    screen = defaults.merge(screen, reply({ slugLength: 9, baseUrl: 'https://s.example', baseUrlSource: 'setting' }, { slugLength: 'settings' }))!;
    screen = domain.merge(screen, reply({ baseUrl: 'https://s.example', baseUrlSource: 'setting' }))!;
    expect(screen).toEqual(reply({ metaMode: 'off', slugLength: 9, baseUrl: 'https://s.example', baseUrlSource: 'setting' }, { metaMode: 'settings', slugLength: 'settings' }));
  });

  it('keeps each form in order on its own', () => {
    const saves = new ConfigSaves();
    const older = saves.begin('defaults');
    saves.begin('domain');
    saves.begin('metadata');
    expect(older.current).toBe(true);
    saves.begin('defaults');
    expect(older.current).toBe(false);
  });
});
