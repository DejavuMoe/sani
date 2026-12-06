import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'svelte/compiler';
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

  type ElementAttr = { type: string; name?: string; value?: unknown };
  type ElementInfo = { name: string; attributes: ElementAttr[] };

  function walkElements(src: string, visit: (el: ElementInfo) => void): void {
    const ast = parse(src, { modern: true });
    const stack: unknown[] = [ast.fragment];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== 'object') continue;
      if (Array.isArray(node)) {
        for (const item of node) stack.push(item);
        continue;
      }
      const rec = node as Record<string, unknown>;
      if (rec.type === 'RegularElement' && typeof rec.name === 'string') {
        visit({
          name: rec.name,
          attributes: Array.isArray(rec.attributes) ? (rec.attributes as ElementAttr[]) : [],
        });
      }
      for (const value of Object.values(rec)) {
        if (value && typeof value === 'object') stack.push(value);
      }
    }
  }

  it('contains zero native <select> elements', () => {
    const hits: string[] = [];
    for (const file of svelteFiles) {
      walkElements(readFileSync(file, 'utf8'), (el) => {
        if (el.name.toLowerCase() === 'select') hits.push(file);
      });
    }
    expect(hits, 'native <select> elements are forbidden').toEqual([]);
  });

  it('contains zero native HTML title= tooltips', () => {
    const hits: string[] = [];
    for (const file of svelteFiles) {
      walkElements(readFileSync(file, 'utf8'), (el) => {
        if (el.attributes.some((a) => a.type === 'Attribute' && a.name === 'title')) {
          hits.push(`${file}: <${el.name} ... title=...>`);
        }
      });
    }
    expect(hits, 'native HTML title= tooltips are forbidden; use use:tooltip').toEqual([]);
  });

  it('contains zero native date/time/color/number inputs', () => {
    const forbidden = new Set(['date', 'time', 'datetime-local', 'color', 'number']);
    const hits: string[] = [];
    for (const file of svelteFiles) {
      walkElements(readFileSync(file, 'utf8'), (el) => {
        if (el.name.toLowerCase() !== 'input') return;
        for (const attr of el.attributes) {
          if (attr.type !== 'Attribute' || attr.name !== 'type' || !Array.isArray(attr.value)) continue;
          const text = attr.value
            .filter((part): part is { type: string; data: string } => typeof part === 'object' && part !== null && (part as { type?: string }).type === 'Text')
            .map((part) => part.data)
            .join('')
            .trim()
            .toLowerCase();
          if (forbidden.has(text)) hits.push(`${file}: type="${text}"`);
        }
      });
    }
    expect(hits, 'native date/time/color/number inputs are forbidden').toEqual([]);
  });
});
