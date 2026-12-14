import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('API response handling', () => {
  it('rejects a successful HTML response instead of publishing a null config', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>proxy</html>')));
    await expect(api.config()).rejects.toMatchObject({
      status: 200, code: 'unknown', message: 'invalid JSON response',
    });
  });

  it('accepts empty 204s and preserves proxy and server errors', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response('proxy', { status: 413 }))
      .mockResolvedValueOnce(Response.json({ error: { code: 'text_too_large' } }, { status: 413 })));
    await expect(api.logout()).resolves.toBeUndefined();
    await expect(api.importLinks('csv')).rejects.toMatchObject({ code: 'too_large' });
    await expect(api.createText({ text: 'test' })).rejects.toMatchObject({ code: 'text_too_large' });
  });
});

describe('file uploads', () => {
  const file = new File(['hello'], 'test.txt');

  function mockUpload(status: number) {
    const sizes: number[] = [];
    let offset = 0;
    vi.stubGlobal('XMLHttpRequest', class {
      upload = {};
      status = status;
      response: unknown = null;
      onload!: () => void;
      open() {}
      setRequestHeader() {}
      send(body: Blob | FormData) {
        if (body instanceof Blob) {
          sizes.push(body.size);
          offset += body.size;
          if (status === 200) this.response = { offset };
        }
        this.onload();
      }
    });
    return sizes;
  }

  it('uses the configured chunk size for the threshold and final partial chunk', async () => {
    const sizes = mockUpload(200);
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ id: 'session', offset: 0 }))
      .mockResolvedValueOnce(Response.json({ id: 42 })));
    await expect(api.uploadFile(file, {}, undefined, undefined, undefined, 2)).resolves.toEqual({ id: 42 });
    expect(sizes).toEqual([2, 2, 1]);
  });

  it.each(['multipart', 'start', 'chunk', 'complete'])('maps a proxy 413 during %s to the file size limit', async stage => {
    const fetch = vi.fn();
    if (stage !== 'start') fetch.mockResolvedValueOnce(Response.json({ id: 'session', offset: 0 }));
    vi.stubGlobal('fetch', fetch.mockResolvedValue(new Response('proxy', { status: 413 })));
    mockUpload(stage === 'complete' ? 200 : 413);
    const size = stage === 'multipart' ? undefined : 2;
    const result = api.uploadFile(file, {}, undefined, undefined, undefined, size);
    await expect(result).rejects.toBeInstanceOf(ApiError);
    await expect(result).rejects.toMatchObject({ status: 413, code: 'file_too_large' });
    expect(fetch).toHaveBeenCalledTimes(stage === 'multipart' ? 0 : stage === 'complete' ? 2 : 1);
  });
});
