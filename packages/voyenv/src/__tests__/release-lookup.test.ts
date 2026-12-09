import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Octokit } from 'octokit';
import { VoyagerService } from '../services/voyager.service.js';
import { InstrumentService } from '../services/instrument.service.js';

const httpError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), { status });

function mockOctokit() {
  const repos = {
    getReleaseByTag: vi.fn(),
    listReleases: vi.fn(),
    getReleaseAsset: vi.fn(),
  };
  const paginate = vi.fn();
  const octokit = { rest: { repos }, paginate } as unknown as Octokit;
  return { octokit, repos, paginate };
}

const published = {
  draft: false,
  assets: [
    { id: 1, name: 'dx-voyager.zip', browser_download_url: 'https://x/1' },
  ],
};

describe('VoyagerService release lookup', () => {
  let dir: string;
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('takes the published release when there is one', async () => {
    const { octokit, repos, paginate } = mockOctokit();
    repos.getReleaseByTag.mockResolvedValue({ data: published });

    const release = await new VoyagerService(octokit)['findRelease']('v2.0.0');

    expect(release).toBe(published);
    expect(repos.getReleaseByTag).toHaveBeenCalledWith({
      owner: 'dxworks',
      repo: 'voyager',
      tag: 'v2.0.0',
    });
    expect(paginate).not.toHaveBeenCalled();
  });

  it('falls back to a draft with that tag when the published lookup is a 404', async () => {
    const { octokit, repos, paginate } = mockOctokit();
    repos.getReleaseByTag.mockRejectedValue(httpError(404));
    const draft = { ...published, draft: true, tag_name: 'v2.0.0' };
    paginate.mockResolvedValue([
      { ...published, tag_name: 'v1.6.3' },
      { ...published, draft: true, tag_name: 'v2.1.0' },
      draft,
    ]);

    const release = await new VoyagerService(octokit)['findRelease']('v2.0.0');

    expect(release).toBe(draft);
    expect(paginate).toHaveBeenCalledWith(repos.listReleases, {
      owner: 'dxworks',
      repo: 'voyager',
      per_page: 100,
    });
  });

  it('does not take a published release found in the list for a draft', async () => {
    const { octokit, repos, paginate } = mockOctokit();
    repos.getReleaseByTag.mockRejectedValue(httpError(404));
    paginate.mockResolvedValue([{ ...published, tag_name: 'v2.0.0' }]);

    await expect(
      new VoyagerService(octokit)['findRelease']('v2.0.0'),
    ).rejects.toThrow(/No Voyager release v2\.0\.0/);
  });

  it('fails when there is neither a published release nor a draft', async () => {
    const { octokit, repos, paginate } = mockOctokit();
    repos.getReleaseByTag.mockRejectedValue(httpError(404));
    paginate.mockResolvedValue([]);

    await expect(
      new VoyagerService(octokit)['findRelease']('v9.9.9'),
    ).rejects.toThrow(/No Voyager release v9\.9\.9.*GH_TOKEN/);
  });

  it('rethrows other API errors instead of looking for a draft', async () => {
    const { octokit, repos, paginate } = mockOctokit();
    repos.getReleaseByTag.mockRejectedValue(httpError(401));

    await expect(
      new VoyagerService(octokit)['findRelease']('v2.0.0'),
    ).rejects.toThrow('HTTP 401');
    expect(paginate).not.toHaveBeenCalled();
  });

  it('downloads a draft file through the API as raw bytes', async () => {
    const { octokit, repos } = mockOctokit();
    const bytes = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]);
    repos.getReleaseAsset.mockResolvedValue({ data: bytes.buffer });
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voyenv-draft-'));
    const target = path.join(dir, 'engine.zip');

    const file = await new VoyagerService(octokit)['downloadDraftAsset'](
      42,
      target,
    );

    expect(file).toBe(target);
    expect(repos.getReleaseAsset).toHaveBeenCalledWith({
      owner: 'dxworks',
      repo: 'voyager',
      asset_id: 42,
      headers: { accept: 'application/octet-stream' },
    });
    expect([...fs.readFileSync(target)]).toEqual([...bytes]);
  });
});

describe('InstrumentService file choice', () => {
  const release = (names: string[]) => [
    {
      tag_name: 'v3.4.1-voyager',
      assets: names.map((name) => ({
        name,
        browser_download_url: `https://x/${name}`,
      })),
    },
  ];
  let dir: string;
  const service = (platform?: 'linux-arm64') => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voyenv-instr-'));
    return new InstrumentService(mockOctokit().octokit, dir, platform);
  };
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('takes the platform zip when the release has it', async () => {
    const download = await service('linux-arm64')['getDownload'](
      { name: 'dxworks/honeydew', asset: 'honeydew.zip' },
      release(['honeydew.zip', 'honeydew-linux-arm64.zip']),
      'v3.4.1-voyager',
    );
    expect(download).toEqual({
      downloadUrl: 'https://x/honeydew-linux-arm64.zip',
      asset: 'honeydew-linux-arm64.zip',
      perPlatform: true,
    });
  });

  it('names the missing file when the release lacks the pinned asset', async () => {
    await expect(
      service()['getDownload'](
        { name: 'dxworks/honeydew', asset: 'honeydew-voyager.zip' },
        release(['honeydew.zip']),
        'v3.4.1-voyager',
      ),
    ).rejects.toThrow(
      'Asset honeydew-voyager.zip not found in dxworks/honeydew v3.4.1-voyager',
    );
  });
});
