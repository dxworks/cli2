import { Octokit } from 'octokit';
import cliProgress from 'cli-progress';
const { Presets, SingleBar } = cliProgress;
import path from 'node:path';
import * as fs from 'node:fs';
import {
  defaultOctokit,
  downloadFile,
  isNotNullNorUndefined,
  log,
  unzip,
} from '@dxworks/common';
import {
  configFile,
  doctorFile,
  dxworks,
  missionFile,
  voyager,
  voyagerAssetName,
} from '../constants.js';
import { getAssetFile } from '../utils.js';
import { pickAsset, PickedAsset, Platform } from '../platform.js';
import semver, { rcompare, SemVer } from 'semver';

export class VoyagerService {
  private octokit: Octokit;
  private readonly directory: string;

  constructor(octokit: Octokit, directory = '.') {
    this.octokit = octokit;
    this.directory = directory;
  }

  /**
   * Installs the engine zip of `voyagerVersion`: the release's `<asset stem>-<platform>.zip` when
   * a platform is given and the release has it, else `voyagerAsset` (or the release's first file).
   * A draft release is read too when the token can see it (V2 before it is published).
   */
  public async downloadAndInstallVoyager(
    voyagerVersion: string,
    voyagerAsset?: string,
    platform?: Platform,
  ): Promise<PickedAsset> {
    const release = await this.findRelease(voyagerVersion);

    const progressBar = new SingleBar(
      {
        format: 'voyager: {action} [{bar}] {percentage}% | ETA: {eta}s',
      },
      Presets.shades_classic,
    );

    const names = release.assets.map((it) => it.name);
    // The asset named in voyenv.yml, or the release's first file; with a platform, its platform zip
    const base = voyagerAsset ?? (platform ? voyagerAssetName : names[0]);
    const picked = pickAsset(names, base, platform);
    const asset = release.assets.find((it) => it.name === picked.name);
    if (!asset)
      throw new Error(
        `Asset ${picked.name} not found in Voyager release ${voyagerVersion}`,
      );
    if (platform && !picked.perPlatform)
      log.warn(
        `${voyagerVersion} has no ${picked.name.replace(/\.zip$/, '')}-${platform}.zip: the package gets every platform's engine programs`,
      );

    const target = path.resolve(this.directory, voyagerAssetName);
    const voyagerArchive = release.draft
      ? await this.downloadDraftAsset(asset.id, target)
      : await downloadFile(
          asset.browser_download_url,
          target,
          { action: 'Downloading' },
          progressBar,
        );
    progressBar?.update({ action: 'Unzipping' });
    await unzip(voyagerArchive, {
      path: this.directory,
      overwriteRootDir: voyager,
    });
    fs.rmSync(voyagerArchive);
    const voyagerDir = path.join(this.directory, voyager);
    fs.rmSync(path.resolve(voyagerDir, 'instruments'), {
      recursive: true,
      force: true,
    });
    fs.readdirSync(voyagerDir).forEach((file) =>
      fs.cpSync(
        path.resolve(voyagerDir, file),
        path.resolve(this.directory, file),
        {
          recursive: true,
        },
      ),
    );
    fs.rmSync(voyagerDir, { recursive: true, force: true });
    // The engine zip's own files win; the defaults only fill in what it lacks
    [
      ['install/default-config.yml', configFile],
      ['install/default-doctor.yml', doctorFile],
      ['install/default-mission.yml', missionFile],
    ].forEach(([asset, file]) => {
      const target = path.resolve(this.directory, file);
      if (!fs.existsSync(target)) fs.cpSync(getAssetFile(asset), target);
    });
    fs.chmodSync(path.resolve(this.directory, 'voyager.sh'), '755');
    progressBar.stop();
    return picked;
  }

  /** The published release with this tag, else a draft with it (visible only with a token that has push access) */
  private async findRelease(tag: string): Promise<VoyagerRelease> {
    try {
      const { data } = await this.octokit.rest.repos.getReleaseByTag({
        owner: dxworks,
        repo: voyager,
        tag,
      });
      return data;
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
    }
    const drafts = await this.octokit.paginate(
      this.octokit.rest.repos.listReleases,
      { owner: dxworks, repo: voyager, per_page: 100 },
    );
    const draft = drafts.find((it) => it.draft && it.tag_name === tag);
    if (!draft)
      throw new Error(
        `No Voyager release ${tag} (a draft is found only with a token that can see it, e.g. GH_TOKEN)`,
      );
    log.info(`Voyager ${tag} is a draft: reading it with the token`);
    return draft;
  }

  /** A draft's files have no public download link: fetch through the API with the token */
  private async downloadDraftAsset(
    assetId: number,
    target: string,
  ): Promise<string> {
    const { data } = await this.octokit.rest.repos.getReleaseAsset({
      owner: dxworks,
      repo: voyager,
      asset_id: assetId,
      headers: { accept: 'application/octet-stream' },
    });
    fs.writeFileSync(target, Buffer.from(data as unknown as ArrayBuffer));
    return target;
  }
}

interface VoyagerRelease {
  draft: boolean;
  assets: { id: number; name: string; browser_download_url: string }[];
}

export async function getLatestVoyagerVersion(): Promise<string> {
  log.info('Computing latest Voyager version...');
  const { data } = await defaultOctokit.rest.repos.listReleases({
    owner: 'dxworks',
    repo: 'voyager',
  });
  const tag = data
    .map((it) => it.tag_name)
    .filter((it) => it.startsWith('v') && semver.valid(it))
    .map((it) => semver.parse(it))
    .filter((it) => it)
    .sort((v1, v2) => rcompare(v1 as SemVer, v2 as SemVer))
    .find(isNotNullNorUndefined)?.raw;
  if (tag == null) return 'v1.5.0';
  return tag;
}
