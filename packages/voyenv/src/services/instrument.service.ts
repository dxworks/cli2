import { InstrumentConfig } from '../model/voyenv.js';
import { pickAsset, Platform } from '../platform.js';
import path from 'node:path';
import semver, { rcompare, SemVer } from 'semver';
import { Octokit } from 'octokit';
import cliProgress from 'cli-progress';
const { Format, MultiBar, Presets } = cliProgress;
type GenericFormatter = cliProgress.GenericFormatter;
type Options = cliProgress.Options;
type Params = cliProgress.Params;
import fs from 'node:fs';
import chalk from 'chalk';
import {
  downloadFile,
  extractOwnerAndRepo,
  humanFileSize,
  isNotNullNorUndefined,
  unzip,
} from '@dxworks/common';

interface TagDetails {
  tag: string | undefined;
  downloadUrl: string | undefined;
  /** The release file taken; undefined for a source zipball (no asset in voyenv.yml) */
  asset?: string;
  perPlatform?: boolean;
}

/** What was installed for one instrument */
export interface InstalledInstrument {
  name: string;
  tag?: string;
  /** asset from voyenv.yml */
  asset?: string;
  /** asset actually downloaded: its platform zip, or `asset` */
  picked?: string;
  perPlatform: boolean;
}

export class InstrumentService {
  private readonly instrumentsDir: string;
  private octokit: Octokit;
  private readonly platform?: Platform;

  /** With a platform, each instrument's `<asset stem>-<platform>.zip` is taken when its release has one */
  constructor(octokit: Octokit, directory = '.', platform?: Platform) {
    this.octokit = octokit;
    this.platform = platform;
    this.instrumentsDir = path.resolve(directory, 'instruments');
    fs.mkdirSync(this.instrumentsDir, { recursive: true });
  }

  public async downloadInstruments(
    instruments: InstrumentConfig[],
  ): Promise<InstalledInstrument[]> {
    const multiProgressBar = new MultiBar({
      clearOnComplete: false,
      hideCursor: true,
      format: this.createFormatter(instruments),
      formatBar: Format.BarFormat,
      barCompleteChar: Presets.shades_classic.barCompleteChar,
      barIncompleteChar: Presets.shades_classic.barIncompleteChar,
    });
    let found: (TagDetails | null)[];
    try {
      found = await Promise.all(
        instruments.map((instrument) =>
          this.downloadAndUnzip(instrument, multiProgressBar),
        ),
      );
    } finally {
      multiProgressBar.stop();
    }
    // A missing instrument fails the install instead of leaving it out silently
    const missing = instruments.filter((_, i) => !found[i]);
    if (missing.length)
      throw new Error(
        `No release found for: ${missing.map((it) => it.name).join(', ')}`,
      );
    return instruments.map((instrument, i) => ({
      name: instrument.name,
      tag: found[i]?.tag,
      asset: instrument.asset,
      picked: found[i]?.asset,
      perPlatform: found[i]?.perPlatform ?? false,
    }));
  }

  private async downloadAndUnzip(
    instrument: InstrumentConfig,
    multiProgressBar: cliProgress.MultiBar,
  ): Promise<TagDetails | null> {
    const singleBar = multiProgressBar.create(100, 0, {
      name: instrument.name,
      state: 'Getting Version',
    });

    const tagDetails = await this.getTag(instrument);

    if (tagDetails && tagDetails.downloadUrl) {
      const instrumentFolder = `${instrument.name.replace('/', '.')}-${tagDetails.tag}`;
      const zipFileName = path.join(
        this.instrumentsDir,
        `${instrumentFolder}.zip`,
      );
      await downloadFile(
        tagDetails.downloadUrl,
        zipFileName,
        {
          name: instrument.name,
          state: 'Downloading',
        },
        singleBar,
      );
      singleBar?.update({ name: instrument.name, state: 'Unzipping' });
      await unzip(zipFileName, {
        path: path.resolve(this.instrumentsDir),
        overwriteRootDir: instrumentFolder,
      });
      fs.rmSync(zipFileName);
      singleBar?.update({ name: instrument.name, state: 'Done' });
      return tagDetails;
    } else {
      singleBar?.update({ name: instrument.name, state: 'No release found' });
      return null;
    }
  }

  private async getLatestInstrumentTag(
    instrument: InstrumentConfig,
  ): Promise<TagDetails | null> {
    const [owner, repo] = extractOwnerAndRepo(instrument.name);
    const { data } = await this.octokit.rest.repos.listReleases({
      owner,
      repo,
    });
    const tag = data
      .map((it) => it.tag_name)
      .filter(
        (it) =>
          it.startsWith('v') && it.endsWith('-voyager') && semver.valid(it),
      )
      .map((it) => semver.parse(it))
      .filter((it) => it)
      .sort((v1, v2) => rcompare(v1 as SemVer, v2 as SemVer))
      .find(isNotNullNorUndefined)?.raw;
    if (tag == null) return null;

    return { tag, ...(await this.getDownload(instrument, data, tag)) };
  }

  /** The file to download: the asset from voyenv.yml (or its platform zip), else the source zipball */
  private async getDownload(
    instrument: InstrumentConfig,
    releases: {
      tag_name: string;
      assets: { name: string; browser_download_url: string }[];
    }[],
    tag: string,
  ): Promise<Omit<TagDetails, 'tag'>> {
    if (instrument.asset) {
      const assets = releases.find((it) => it.tag_name === tag)?.assets ?? [];
      const picked = pickAsset(
        assets.map((it) => it.name),
        instrument.asset,
        this.platform,
      );
      const asset = assets.find((it) => it.name === picked.name);
      // The release exists but lacks the file: say so, not "no release found"
      if (!asset)
        throw new Error(
          `Asset ${picked.name} not found in ${instrument.name} ${tag}`,
        );
      return {
        downloadUrl: asset.browser_download_url,
        asset: picked.name,
        perPlatform: picked.perPlatform,
      };
    } else {
      const [owner, repo] = extractOwnerAndRepo(instrument.name);

      return {
        downloadUrl: (
          await this.octokit.rest.repos.downloadZipballArchive({
            owner,
            repo,
            ref: tag,
          })
        ).url,
      };
    }
  }

  private async getTag(
    instrumentConfig: InstrumentConfig,
  ): Promise<TagDetails | null> {
    if (instrumentConfig.tag === undefined) {
      return await this.getLatestInstrumentTag(instrumentConfig);
    } else {
      const [owner, repo] = extractOwnerAndRepo(instrumentConfig.name);
      const release = (
        await this.octokit.rest.repos.getReleaseByTag({
          owner,
          repo,
          tag: instrumentConfig.tag,
        })
      ).data;

      return {
        tag: instrumentConfig.tag,
        ...(await this.getDownload(
          instrumentConfig,
          [release],
          instrumentConfig.tag,
        )),
      };
    }
  }

  public createFormatter(instruments: InstrumentConfig[]): GenericFormatter {
    const maxNameLen = Math.max(...instruments.map((it) => it.name.length));
    return function (
      options: Options,
      params: Params,
      payload: { name: string; state: string },
    ) {
      const name = payload?.name ?? 'unknown';
      const state = payload?.state ?? 'unknown';
      const bar = options.formatBar?.call(null, params.progress, options) ?? '';
      const pct = (Math.floor(params.progress * 100) + '').padStart(3);
      const size = `${humanFileSize(params.value)} / ${humanFileSize(params.total)}`;
      const color = state === 'Done' ? chalk.green : chalk.yellow;
      return `${name.padEnd(maxNameLen)}: ${color(state.padEnd(15))} [${bar}] ${pct}% | ${size}`;
    };
  }
}
