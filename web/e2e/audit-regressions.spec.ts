import { expect, test, type Page, type Route } from '@playwright/test';
import { startSani, stopSani, type SaniFixture } from './fixture';

const base = 'http://127.0.0.1:18778';
const password = 'local-regressions-fixture';
const phone = { width: 375, height: 812 };
let server: SaniFixture | undefined;

test.use({ baseURL: base });
test.beforeAll(async () => { server = await startSani(base, password); });
test.afterAll(() => stopSani(server));
test.beforeEach(async ({ page }) => {
  expect((await page.request.post('/api/admin/v1/session', { data: { password } })).ok()).toBe(true);
});

async function createLink(page: Page, slug: string) {
  const response = await page.request.post('/api/admin/v1/links', { data: { slug, url: `https://example.org/${slug}` } });
  expect(response.ok()).toBe(true);
  const { id } = await response.json();
  return page.locator(`[data-link="${id}"]`);
}

async function command(page: Page, query: string) {
  await page.keyboard.press('Control+k');
  const input = page.locator('dialog.palette[open] input');
  await input.fill(query);
  await expect(page.locator('.palette [aria-selected="true"] .name')).toHaveText(query);
  await input.press('Enter');
}

test('opening another link from multi-select makes Delete act only on the opened link', async ({ page }) => {
  const a = await createLink(page, 'picked-a');
  const b = await createLink(page, 'opened-b');
  await page.goto('/admin/');
  await page.locator('.toolbar .pick').click();
  await a.locator('button.main').click();
  await expect(a.getByRole('checkbox')).toBeChecked();
  await command(page, '/opened-b');
  await expect(b.locator('.detail')).toBeVisible();
  await expect(page.locator('.toolbar .pick')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Delete');
  await expect(b).toHaveCount(0);
  await expect(a).toBeVisible();
  const id = await a.getAttribute('data-link');
  expect((await page.request.get(`/api/admin/v1/links/${id}`)).ok()).toBe(true);
});

test('palette sign-out protects a draft and stays out of recent commands', async ({ page }) => {
  const row = await createLink(page, 'keep-draft');
  await page.goto('/admin/');
  await row.locator('button.main').press('e');
  const field = row.locator('[id^="edit-url-"]');
  await field.fill('https://example.org/unsaved');
  await command(page, 'Sign out');
  const guard = page.getByRole('dialog', { name: 'Save changes before leaving?' });
  await guard.getByRole('button', { name: 'Keep editing' }).click();
  await expect(field).toHaveValue('https://example.org/unsaved');
  expect(await page.evaluate(() => localStorage.getItem('sani.recentCommands') ?? '')).not.toContain('sign-out');
  // Older clients could have persisted sign-out as the first recent command.
  await page.evaluate(() => localStorage.setItem('sani.recentCommands', '["sign-out","kind-all"]'));
  await page.keyboard.press('Control+k');
  await expect(page.locator('.palette[open] input')).toHaveValue('');
  await expect(page.locator('.palette [aria-selected="true"] .name')).toHaveText('Show all types');
  await expect(page.getByRole('option', { name: 'Sign out', exact: true })).toHaveCount(0);
});

test('a late stats 404 cannot close the next detail', async ({ page }) => {
  const a = await createLink(page, 'stale-stats');
  const b = await createLink(page, 'current-stats');
  await page.goto('/admin/');
  const path = `**/api/admin/v1/links/${await a.getAttribute('data-link')}/stats?*`;
  let hold!: (route: Route) => void;
  const pending = new Promise<Route>(resolve => hold = resolve);
  await page.route(path, hold);
  // Join a hover prefetch, which outlives the detail's own AbortController.
  await a.locator('button.main').hover();
  const route = await pending;
  await a.locator('button.main').click();
  await expect(a.locator('.detail')).toBeVisible();
  await b.locator('button.main').click();
  await expect(b.locator('button.main')).toHaveAttribute('aria-expanded', 'true');
  const response = page.waitForResponse(path);
  await route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'no such link' } } });
  await (await response).finished();
  await expect(a.locator('.detail')).toHaveCount(0);
  await expect(b.locator('button.main')).toHaveAttribute('aria-expanded', 'true');
  await expect(b.locator('.detail')).toBeVisible();
});

test('Show all types from Settings clears the file filter and its address', async ({ page }) => {
  const row = await createLink(page, 'all-types');
  await page.goto('/admin/?kind=file');
  await expect(page.locator('.toolbar .kind')).toHaveText('Files');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL('/admin/settings');
  await command(page, 'Show all types');
  await expect(page.locator('.toolbar .kind')).toHaveText('All types');
  await expect(row).toBeVisible();
  await expect(page).toHaveURL('/admin/');
});

test('palette search fits above its list and reopening starts at the top', async ({ page }) => {
  await page.goto('/admin/');
  await expect(page.locator('#composer-url')).toBeVisible();
  for (const viewport of [{ width: 1280, height: 860 }, phone]) {
    await page.setViewportSize(viewport);
    const palette = page.locator('dialog.palette[open]');
    await page.keyboard.press('Control+k');
    await expect(palette).toHaveCSS('opacity', '1');
    const field = await palette.locator('.palette-field').boundingBox();
    const input = await palette.locator('input').boundingBox();
    const list = palette.locator('.list');
    const box = await list.boundingBox();
    expect(input!.x).toBeGreaterThanOrEqual(field!.x);
    expect(input!.x + input!.width).toBeLessThanOrEqual(field!.x + field!.width);
    expect(input!.y).toBeGreaterThanOrEqual(field!.y);
    expect(input!.y + input!.height).toBeLessThanOrEqual(field!.y + field!.height);
    expect(input!.y + input!.height).toBeLessThanOrEqual(box!.y);
    await list.evaluate(el => el.scrollTop = el.scrollHeight);
    expect(await list.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
    await page.keyboard.press('Control+k');
    await expect(list).toHaveJSProperty('scrollTop', 0);
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
  }
});

test('Escape in the expiry menu keeps the dirty editor open', async ({ page }) => {
  const row = await createLink(page, 'expiry-escape');
  await page.goto('/admin/');
  await row.locator('button.main').press('e');
  const field = row.locator('[id^="edit-url-"]');
  await field.fill('https://example.org/still-editing');
  const trigger = row.locator('.editor .expiry > button');
  await trigger.click();
  const menu = page.locator('.menu:popover-open');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(field).toHaveValue('https://example.org/still-editing');
});

test('reduced motion skips the detail slide and row deletion animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await createLink(page, 'stays');
  const row = await createLink(page, 'no-motion');
  await page.goto('/admin/');
  await expect(row).toBeVisible();
  // Record Web Animations at creation, including those on nodes since removed.
  const durations = await page.evaluateHandle(() => {
    const seen: number[] = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (this.matches('.detail, .card li')) seen.push(Number(animation.effect!.getTiming().duration));
      return animation;
    };
    return seen;
  });
  await row.locator('button.main').click();
  await expect(row.locator('.detail')).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(row).toHaveCount(0);
  expect((await durations.jsonValue()).filter(ms => ms !== 0)).toEqual([]);
});

async function chooseFile(page: Page) {
  await page.goto('/admin/');
  await page.getByRole('tab', { name: 'Files', exact: true }).click();
  const panel = page.locator('#create-panel-file');
  await panel.locator('input[type=file]').setInputFiles({
    name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes'),
  });
  return panel;
}

test('upload controls disappear while the clipboard write is still pending', async ({ page }) => {
  const panel = await chooseFile(page);
  await page.evaluate(() => {
    navigator.clipboard.write = () => new Promise<void>(resolve => {
      window.addEventListener('finish-copy', () => resolve(), { once: true });
    });
  });
  let hold!: (route: Route) => void;
  const pending = new Promise<Route>(resolve => hold = resolve);
  await page.route('**/api/admin/v1/files', hold);
  await panel.locator('.go').click();
  await expect(panel.locator('.cancel-upload')).toBeVisible();
  await expect(panel.getByRole('progressbar')).toBeVisible();
  await (await pending).continue();
  await expect(page.locator('.row', { hasText: 'notes.txt' })).toBeVisible();
  await expect(panel.locator('.cancel-upload, [role=progressbar]')).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('finish-copy')));
  await expect(page.locator('.toast')).toContainText('Copied');
});

test('a plain-text 413 on upload names the file limit, not the import limit', async ({ page }) => {
  const panel = await chooseFile(page);
  await page.route('**/api/admin/v1/files', route => route.fulfill({ status: 413, contentType: 'text/plain', body: 'Too large' }));
  await panel.locator('.go').click();
  await expect(panel.getByRole('alert')).toHaveText('That file is over the size limit');
});

test('Enter during IME composition leaves the slug draft unsubmitted', async ({ page }) => {
  await page.goto('/admin/');
  const url = page.locator('#composer-url');
  const slug = page.locator('#composer-slug');
  await url.fill('https://example.org/composing');
  await slug.fill('ime-draft');
  const accepted = await slug.evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Enter', isComposing: true, bubbles: true, cancelable: true,
  })));
  expect(accepted).toBe(true);
  await expect(url).toHaveValue('https://example.org/composing');
  await expect(slug).toBeEnabled();
  await slug.press('Enter');
  await expect(page.locator('.row .slug', { hasText: '/ime-draft' })).toBeVisible();
});

async function setPassword(page: Page, value: string) {
  await page.getByRole('button', { name: 'No password' }).click();
  const field = page.getByRole('dialog', { name: 'Access password' }).getByLabel('Access password');
  await field.fill(value);
  await field.press('Enter');
  await expect(field).toBeHidden();
}

test('copying again on the new-link result keeps the password', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await page.goto('/admin/new');
  await page.locator('#composer-url').fill('https://example.org/copy-again');
  await setPassword(page, 'copy-me');
  await page.locator('.composer .go').click();
  const url = await page.locator('.result .short').getAttribute('href');
  await page.evaluate(() => navigator.clipboard.writeText('cleared'));
  await page.locator('.result .actions .primary').click();
  await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n')))
    .toBe(`${url}\nPassword: copy-me`);
});

test('selected and untagged filters stay reachable on phones with two to four tags', async ({ page }) => {
  await page.setViewportSize(phone);
  for (let count = 1; count <= 4; count++) {
    const data = { name: `Tag ${count}`, color: 'blue' };
    expect((await page.request.post('/api/admin/v1/tags', { data })).ok()).toBe(true);
    if (count < 2) continue;
    await page.goto('/admin/');
    await page.getByRole('button', { name: 'More tags' }).click();
    const choices = page.locator('dialog[open] .tag-choice');
    await expect(choices).toHaveCount(count);
    await choices.last().click();
    const filters = page.locator('.tag-filters');
    const selected = filters.locator('.tag-filter[aria-pressed=true]');
    await expect(selected).toContainText('Tag ');
    await expect(selected).toBeInViewport();
    const untagged = filters.getByRole('button', { name: /^Untagged/ });
    await expect(untagged).toBeInViewport();
    await untagged.click();
    await expect(untagged).toHaveAttribute('aria-pressed', 'true');
  }
});

test('a 64-character password fits the phone composer and detail card', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto('/admin/');
  const value = 'W'.repeat(64);
  await page.locator('#composer-url').fill('https://example.org/long-password');
  await setPassword(page, value);
  await expect(page.locator('.composer .value')).toHaveText(value);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone.width);
  await page.locator('#create-panel-url .go').click();
  const row = page.locator('.row', { hasText: 'long-password' });
  await row.locator('button.main').click();
  await row.getByRole('button', { name: 'Show password' }).click();
  await expect(row.locator('.password .code')).toHaveText(value);
  const card = await page.locator('.list-section .card').boundingBox();
  for (const name of ['Hide password', 'Copy password']) {
    const button = row.getByRole('button', { name, exact: true });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(card!.x);
    expect(box!.x + box!.width).toBeLessThanOrEqual(card!.x + card!.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone.width);
});

test('Enter reports an invalid default slug length immediately', async ({ page }) => {
  await page.goto('/admin/settings');
  const length = page.locator('#default-slugLength');
  await length.fill('2');
  expect(await length.getAttribute('aria-invalid')).not.toBe('true');
  await length.press('Enter');
  // A retrying assertion would also pass after the normal 600ms debounce.
  expect(await length.getAttribute('aria-invalid')).toBe('true');
});

test('only the first keyboard shortcut omits its top hairline', async ({ page }) => {
  await page.goto('/admin/');
  await expect(page.locator('#composer-url')).toBeVisible();
  await page.keyboard.press('?');
  const rows = page.getByRole('dialog', { name: 'Keyboard shortcuts' }).locator('dl.keys > div');
  await expect(rows.first()).toHaveCSS('--hbt', 'rgba(0, 0, 0, 0)');
  await expect(rows.nth(1)).not.toHaveCSS('--hbt', 'rgba(0, 0, 0, 0)');
});

test('the initial dark page sets the browser theme color before the app loads', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.route('**/admin/assets/*.js', route => route.abort());
  await page.goto('/admin/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111113');
});

test('the slug placeholder uses the secondary text color', async ({ page }) => {
  await page.goto('/admin/');
  const colors = await page.locator('#composer-slug').evaluate(el => {
    const sample = document.createElement('span');
    sample.style.color = 'var(--text-3)';
    el.after(sample);
    const expected = getComputedStyle(sample).color;
    sample.remove();
    return { expected, placeholder: getComputedStyle(el, '::placeholder').color };
  });
  expect(colors.placeholder).toBe(colors.expected);
});

test('a failed favicon is retried after editing the host', async ({ page }) => {
  const row = await createLink(page, 'new-icon');
  // Metadata fetching is off in the fixture. Advertise an icon on both hosts.
  await page.route('**/api/admin/v1/links**', async route => {
    const response = await route.fetch();
    const json = await response.json();
    for (const link of json.items ?? [json.link ?? json]) {
      if (link.slug === 'new-icon') link.icon = true;
    }
    await route.fulfill({ response, json });
  });
  await page.route('**/favicons/example.org', route => route.fulfill({ status: 404 }));
  await page.route('**/favicons/example.net', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle r="8"/></svg>',
  }));
  const missing = page.waitForResponse('**/favicons/example.org');
  await page.goto('/admin/');
  expect((await missing).status()).toBe(404);
  await expect(row.locator('.letter')).toBeVisible();
  await row.locator('button.main').press('e');
  const url = row.locator('[id^="edit-url-"]');
  await url.fill('https://example.net/updated');
  // The detail panel is still sliding open; a click on Save can miss it.
  await url.press('Control+Enter');
  await expect(row.locator('form.editor')).toHaveCount(0);
  const icon = row.locator('img.fav');
  await expect(icon).toHaveAttribute('src', '/api/admin/v1/favicons/example.net');
  await expect(icon).toHaveJSProperty('naturalWidth', 16);
});
