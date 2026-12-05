import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dicts } from './i18n.svelte';

const here = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(here, '../..');
const repoRoot = resolve(webDir, '..');

function walk(dir: string, match: (name: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, match));
    else if (match(entry.name)) out.push(full);
  }
  return out;
}

function backendErrorCodes(): string[] {
  const serverDir = join(repoRoot, 'internal', 'server');
  const files = walk(serverDir, (name) => name.endsWith('.go') && !name.endsWith('_test.go'));
  const codes = new Set<string>();
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/writeError\(w, http\.Status\w+, "([a-z_]+)"/g)) codes.add(m[1]);
    for (const m of src.matchAll(/writeJSON\(w, http\.Status\w+, map\[string\]any\{\s*"error": apiError\{Code: "([a-z_]+)"/g)) {
      codes.add(m[1]);
    }
    for (const m of src.matchAll(/\bbadInput\("([a-z_]+)"/g)) codes.add(m[1]);
    for (const m of src.matchAll(/\btooLarge\("([a-z_]+)"/g)) codes.add(m[1]);
    for (const m of src.matchAll(/&inputError\{(?:http\.Status\w+|\d+),\s*"([a-z_]+)"/g)) codes.add(m[1]);
    const table = /var linkErrors = map\[error\]string\{([^}]*)\}/.exec(src);
    if (table) {
      for (const m of table[1].matchAll(/"([a-z_]+)"/g)) codes.add(m[1]);
    }
  }
  return [...codes].sort();
}

describe('i18n invariants', () => {
  it('keeps 100% zh/en key parity with non-empty values', () => {
    const zhKeys = Object.keys(dicts.zh);
    const enKeys = Object.keys(dicts.en);

    const missingInEn = zhKeys.filter((k) => !(k in dicts.en) || !dicts.en[k].trim());
    const extraInEn = enKeys.filter((k) => {
      if (k in dicts.zh) return false;
      // English plural forms (.one / .other) are allowed when the base key exists in zh.
      const base = k.replace(/\.(one|other)$/, '');
      return !(base !== k && base in dicts.zh);
    });
    const emptyInZh = zhKeys.filter((k) => !dicts.zh[k].trim());

    expect(missingInEn, 'keys missing or empty in en').toEqual([]);
    expect(extraInEn, 'orphan keys in en without zh base').toEqual([]);
    expect(emptyInZh, 'empty keys in zh').toEqual([]);
  });

  it('covers 100% of backend API error codes in both zh and en', () => {
    const codes = backendErrorCodes();
    expect(codes.length).toBeGreaterThan(20);

    const missingZh = codes.filter((code) => !(`err.${code}` in dicts.zh));
    const missingEn = codes.filter((code) => !(`err.${code}` in dicts.en));

    expect(missingZh, 'backend error codes missing from zh').toEqual([]);
    expect(missingEn, 'backend error codes missing from en').toEqual([]);
  });
});

describe('dependency invariants', () => {
  it('allows only minimal non-UI runtime dependencies in web/package.json', () => {
    const pkg = JSON.parse(readFileSync(join(webDir, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    const allowed = new Set([
      '@fontsource-variable/inter',
      '@fontsource/ibm-plex-mono',
      'uqr',
    ]);
    const actual = Object.keys(pkg.dependencies ?? {});
    const disallowed = actual.filter((dep) => !allowed.has(dep));
    expect(disallowed, 'unexpected runtime dependencies (no UI or icon libraries allowed)').toEqual([]);
  });
});

describe('custom control invariants (static Svelte lint)', () => {
  const svelteFiles = walk(join(webDir, 'src'), (name) => name.endsWith('.svelte'));

  function stripScriptAndStyle(src: string): string {
    return src
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '');
  }

  it('contains zero native <select> elements', () => {
    const hits: string[] = [];
    for (const file of svelteFiles) {
      const markup = stripScriptAndStyle(readFileSync(file, 'utf8'));
      if (/<select\b/i.test(markup)) hits.push(file);
    }
    expect(hits, 'native <select> elements are forbidden').toEqual([]);
  });

  it('contains zero native HTML title= tooltips', () => {
    const hits: string[] = [];
    for (const file of svelteFiles) {
      const markup = stripScriptAndStyle(readFileSync(file, 'utf8'));
      // Match lowercase HTML elements with a title= attribute; uppercase tags are Svelte components (e.g. <Dialog title=...>).
      for (const m of markup.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/g)) {
        const attrs = m[2];
        if (/\btitle\s*=/.test(attrs)) {
          hits.push(`${file}: <${m[1]} ... title=...>`);
        }
      }
    }
    expect(hits, 'native HTML title= tooltips are forbidden; use use:tooltip').toEqual([]);
  });

  it('contains zero native date/time/color/number inputs', () => {
    const hits: string[] = [];
    for (const file of svelteFiles) {
      const markup = stripScriptAndStyle(readFileSync(file, 'utf8'));
      const m = markup.match(/type\s*=\s*["'](date|time|datetime-local|color|number)["']/i);
      if (m) hits.push(`${file}: ${m[0]}`);
    }
    expect(hits, 'native date/time/color/number inputs are forbidden').toEqual([]);
  });
});
