import assert from 'node:assert/strict';
import test from 'node:test';
import { actionPinProblems, apiLimitProblems, behaviorProblems, changelogProblems, devServerBindingProblems, imageTagProblems, runChecks } from './check.ts';
import { appStrings, read } from './source.ts';

test('both home demos resolve every quoted app string in both languages', () => {
  const dictionaries = appStrings();
  for (const component of ['HomePage', 'ShortenDemo']) {
    const source = read(`docs/.vitepress/theme/components/${component}.vue`);
    for (const [, key] of source.matchAll(/\bs\('([\w.]+)'\)/g)) {
      for (const lang of ['zh', 'en'] as const) assert(dictionaries[lang][key], `${lang}: ${key}`);
    }
  }
  assert.equal(dictionaries.zh['composer.label'], '网址');
  assert.equal(dictionaries.en['composer.label'], 'URL');
  assert.equal(dictionaries.zh['composer.submit'], '缩短');
});

test('container tags retain v and cannot fall back to floating aliases', () => {
  const compose = read('compose.yaml');
  const workflow = read('.github/workflows/release.yml');
  assert.deepEqual(imageTagProblems(compose, workflow), []);
  for (const tag of ['latest', '0.7.0', 'v0.7']) {
    assert(imageTagProblems(compose.replace(/sani:v[\w.-]+/, `sani:${tag}`), workflow).length);
  }
  assert.deepEqual(imageTagProblems(compose.replace(/sani:v[\w.-]+/, 'sani:v0.7.0-rc.1'), workflow), []);
  assert(imageTagProblems(compose, workflow.replace('latest=false', 'latest=auto')).length);
  assert(imageTagProblems(compose, workflow.replace('type=raw,value=${{ github.ref_name }}', 'type=semver,pattern={{version}}')).length);
});

test('current docs agree; false durability, backup and timing promises fail', () => {
  assert.deepEqual(runChecks().flatMap(c => c.problems), []);
  for (const dir of ['', 'en/']) {
    const stats = read(`docs/${dir}guide/statistics.md`);
    const ops = read(`docs/${dir}guide/operations.md`);
    for (const bad of ['最多丢失最后 2 秒', 'at most the last 2 seconds']) {
      assert(behaviorProblems(stats + bad, ops, 2, 32).some(p => p.startsWith('durability:')));
    }
    assert(behaviorProblems(stats, ops + 'a copy taken after the database has every file', 2, 32).some(p => p.startsWith('backup:')));
    assert(behaviorProblems(stats, ops, 3, 32).some(p => p.includes('interval')));
    assert(behaviorProblems(stats, ops, 2, 33).some(p => p.includes('download bound')));
    assert(behaviorProblems(stats + 'stores date strings', ops, 2, 32).some(p => p.includes('integer day')));
    const api = read(`docs/${dir}reference/api.md`);
    assert.deepEqual(apiLimitProblems(api), []);
    assert(apiLimitProblems(api.replace('**8,192', '**2,000')).some(p => p.includes('MaxURLLength')));
    assert(apiLimitProblems(api.replaceAll('text_type', 'format')).some(p => p.includes('text_type')));
  }
});

test('external GitHub Actions uses must be pinned to 40-hex commit SHAs', () => {
  const sha = '3d3c42e5aac5ba805825da76410c181273ba90b1';
  const good = [
    'steps:',
    `  - uses: actions/checkout@${sha} # v7.0.1`,
    `  - uses: "actions/setup-go@${sha}"`,
    '  - uses: ./.github/actions/setup',
    '  # - uses: actions/checkout@v4',
  ].join('\n');
  assert.deepEqual(actionPinProblems('.github/workflows/ci.yml', good), []);

  for (const bad of [
    '  - uses: actions/checkout@v4',
    '  - uses: actions/checkout@3d3c42e',
    `  - uses: actions/checkout@${sha.toUpperCase()}`,
    '  - uses: "actions/checkout@main"',
    '  - uses: actions/checkout',
  ]) {
    assert(actionPinProblems('.github/workflows/ci.yml', bad).length === 1, `expected failure for: ${bad}`);
  }
});

test('dev server bindings stay pinned to 127.0.0.1', () => {
  const base = {
    makefile: read('Makefile'),
    viteConfigs: { 'web/vite.config.ts': read('web/vite.config.ts') },
    docsPackageJson: read('docs/package.json'),
  };
  assert.deepEqual(devServerBindingProblems(base), []);

  assert(devServerBindingProblems({ ...base, makefile: base.makefile.replace('127.0.0.1:8080', '0.0.0.0:8080') }).length > 0);
  assert(devServerBindingProblems({ ...base, makefile: base.makefile.replace('127.0.0.1:8080', ':8080') }).length > 0);
  assert(devServerBindingProblems({ ...base, makefile: `${base.makefile}\ndev-extra:\n\tvite --host\n` }).length > 0);

  assert(devServerBindingProblems({
    ...base,
    viteConfigs: { 'web/vite.config.ts': base.viteConfigs['web/vite.config.ts'].replace("'127.0.0.1'", "'0.0.0.0'") },
  }).length > 0);
  assert(devServerBindingProblems({
    ...base,
    viteConfigs: { 'web/vite.config.ts': base.viteConfigs['web/vite.config.ts'].replace("host: '127.0.0.1',", 'host: true,') },
  }).length > 0);
  assert(devServerBindingProblems({
    ...base,
    viteConfigs: { 'web/vite.config.ts': base.viteConfigs['web/vite.config.ts'].replace("host: '127.0.0.1',\n", '') },
  }).length > 0);

  assert(devServerBindingProblems({
    ...base,
    docsPackageJson: base.docsPackageJson.replace('--host 127.0.0.1', '--host'),
  }).length > 0);
  assert(devServerBindingProblems({
    ...base,
    docsPackageJson: base.docsPackageJson.replace('--host 127.0.0.1', '--host 0.0.0.0'),
  }).length > 0);
  assert(devServerBindingProblems({
    ...base,
    docsPackageJson: base.docsPackageJson.replace(' --host 127.0.0.1', ''),
  }).length > 0);
});

test('bilingual changelogs exist and keep matching valid structure', () => {
  const zh = read('docs/project/changelog.md');
  const en = read('docs/en/project/changelog.md');
  assert.deepEqual(changelogProblems(zh, en), []);
  assert(changelogProblems(undefined, en).some(p => p.includes('docs/project/changelog.md is missing')));
  assert(changelogProblems(zh, undefined).some(p => p.includes('docs/en/project/changelog.md is missing')));

  const validReleased = '# Changelog\n\n## v1.0.1\n\n- Fix\n\n## v1.0.0\n\n- Init\n';
  assert.deepEqual(changelogProblems(validReleased, validReleased), []);

  assert(changelogProblems(
    '# 更新日志\n\n## Unreleased\n\n- 变更\n\n## v1.0.0\n\n- 初始\n',
    '# Changelog\n\n## v1.0.0\n\n- Init\n',
  ).some(p => p.includes('differ')));

  assert(changelogProblems(
    '# 更新日志\n\n## v1.0.0\n\n## Unreleased\n',
    '# Changelog\n\n## v1.0.0\n\n## Unreleased\n',
  ).some(p => p.includes('first heading')));

  assert(changelogProblems(
    '# 更新日志\n\n## 1.0.0\n',
    '# Changelog\n\n## 1.0.0\n',
  ).some(p => p.includes('invalid changelog heading')));

  assert(changelogProblems(
    '# 更新日志\n\n## Unreleased\n\n- 变更\n\n## v1.0.0\n',
    '# Changelog\n\n## Unreleased\n\n## v1.0.0\n',
  ).some(p => p.includes('Unreleased')));
});
