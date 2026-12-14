import { afterEach, expect, it, vi } from 'vitest';
import { copyLater } from './clipboard';

afterEach(() => vi.unstubAllGlobals());

it('handles a late text rejection even if the clipboard refused the item without reading it', async () => {
  const write = vi.fn().mockRejectedValue(new Error('denied'));
  vi.stubGlobal('navigator', { clipboard: { write } });
  vi.stubGlobal('window', { isSecureContext: true });
  vi.stubGlobal('ClipboardItem', class {});
  let reject!: (error: Error) => void;
  const copied = copyLater(new Promise<string>((_, fail) => { reject = fail; }));
  await Promise.resolve();
  expect(write).toHaveBeenCalledOnce();
  reject(new Error('creation failed'));
  expect(await copied).toBe(false);
  // Let Node report any unhandled rejection from the unread Blob.
  await new Promise(resolve => setImmediate(resolve));
});
