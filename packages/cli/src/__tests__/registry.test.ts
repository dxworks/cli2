import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchLatestManifest, NPM_REGISTRY_URL } from '../registry.js';

function mockFetch(response: Partial<Response>) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('registry', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('fetchLatestManifest', () => {
    it('requests the latest manifest from npmjs with an encoded scoped name', async () => {
      const fetchMock = mockFetch({
        ok: true,
        json: async () => ({
          name: '@dxworks/voyenv',
          version: '0.5.0',
          description: 'Voyager environment',
        }),
      });

      const manifest = await fetchLatestManifest('@dxworks/voyenv');

      expect(fetchMock).toHaveBeenCalledWith(
        `${NPM_REGISTRY_URL}/@dxworks%2Fvoyenv/latest`,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      expect(manifest).toEqual({
        name: '@dxworks/voyenv',
        version: '0.5.0',
        description: 'Voyager environment',
      });
    });

    it('rejects when the registry returns an error status', async () => {
      mockFetch({ ok: false, status: 404, statusText: 'Not Found' });

      await expect(fetchLatestManifest('@dxworks/nope')).rejects.toThrow(
        '404 Not Found',
      );
    });
  });
});
