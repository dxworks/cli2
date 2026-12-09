import { Command, Option } from 'commander';
import YAML from 'yaml';
import fs from 'node:fs';
import { Voyenv } from '../model/voyenv.js';
import { VoyagerService } from '../services/voyager.service.js';
import {
  InstalledInstrument,
  InstrumentService,
} from '../services/instrument.service.js';
import { PickedAsset, PLATFORM_CHOICES, resolvePlatform } from '../platform.js';
import { Octokit } from 'octokit';
import path from 'node:path';
import { defaultOctokit, log } from '@dxworks/common';
import { defaultVoyenvFileName } from '../constants.js';
import { _package } from '../utils.js';

export const voyenvInstall = new Command()
  .name('install')
  .description(
    'Will download and install a voyager release as well as its instruments and runtimes as specified in the configuration file',
  )
  .argument(
    '[voyenvFilePath]',
    'The voyenv file with the configuration of the voyager release. By default, it is voyenv.yml',
    defaultVoyenvFileName,
  )
  .addOption(
    new Option(
      '-p, --platform <platform>',
      "package for one platform: each release's <asset stem>-<platform>.zip when it has one, else the asset from the file. all (default) = the assets from the file; current = this machine",
    ).choices(PLATFORM_CHOICES),
  )
  .option(
    '-r, --report <file>',
    'append a Markdown table of what was installed to this file (e.g. $GITHUB_STEP_SUMMARY)',
  )
  .action(async (file: string, options: InstallOptions) => {
    await install(file, options);
    process.exit(0);
  });

export interface InstallOptions {
  platform?: string;
  report?: string;
}

/** Installs the release described by `file` into `<file's folder>/<name>`; returns that folder */
export async function install(
  file: string,
  options: InstallOptions = {},
): Promise<string> {
  const platform = resolvePlatform(options.platform);
  log.info(`Installing Voyager from ${file}`);

  const voyenvString = fs.readFileSync(file, 'utf-8');

  const voyenv = YAML.parse(voyenvString) as Voyenv;

  if (voyenv.voyenv_version && voyenv.voyenv_version !== _package.version)
    log.warn(
      `${file} pins voyenv ${voyenv.voyenv_version}, this is voyenv ${_package.version}`,
    );

  log.info(
    `Setting up release ${voyenv.name} for ${platform ?? 'all platforms'}`,
  );

  const voyenvDir = path.dirname(path.resolve(file));
  log.info(`voyenvDir: ${voyenvDir}, type: ${typeof voyenvDir}`);
  log.info(`voyenv.name: ${voyenv.name}, type: ${typeof voyenv.name}`);
  const rootDir = path.join(voyenvDir, voyenv.name);
  fs.mkdirSync(rootDir, { recursive: true });

  const octokit = getOctokit(voyenv);

  log.info('Downloading voyager');
  const engine = await new VoyagerService(
    octokit,
    rootDir,
  ).downloadAndInstallVoyager(
    voyenv.voyager_version,
    voyenv.voyager_asset,
    platform,
  );
  log.info('Downloading Instruments');
  const installed = await new InstrumentService(
    octokit,
    rootDir,
    platform,
  ).downloadInstruments(voyenv.instruments);

  installed.forEach((it) =>
    log.info(`${it.name} ${it.tag}: ${it.picked ?? 'source zipball'}`),
  );
  if (options.report)
    fs.appendFileSync(
      options.report,
      reportTable(platform, voyenv, engine, installed),
    );

  // The package's own voyenv.yml names the files it was made from
  voyenv.voyager_asset = engine.name;
  voyenv.instruments.forEach((it, i) => {
    if (installed[i].picked) it.asset = installed[i].picked;
  });

  if (voyenv.name !== '.') {
    log.info('Copying Voyenv');
    voyenv.name = '.';
    fs.writeFileSync(
      path.resolve(rootDir, defaultVoyenvFileName),
      YAML.stringify(voyenv),
      { encoding: 'utf-8' },
    );
  }

  return rootDir;
}

/** What went into the package, per repo: its platform zip or the all-platform one */
export function reportTable(
  platform: string | undefined,
  voyenv: Voyenv,
  engine: PickedAsset,
  installed: InstalledInstrument[],
): string {
  const kind = (asset: string | undefined, perPlatform: boolean) => {
    if (!platform) return 'all platforms';
    if (perPlatform) return `${platform} only`;
    return asset
      ? `all platforms (no ${asset.replace(/\.zip$/, '')}-${platform}.zip)`
      : 'source zipball';
  };
  const rows = [
    `| dxworks/voyager (engine) | ${voyenv.voyager_version} | ${engine.name} | ${kind(voyenv.voyager_asset ?? engine.name, engine.perPlatform)} |`,
    ...installed.map(
      (it) =>
        `| ${it.name} | ${it.tag ?? ''} | ${it.picked ?? 'source zipball'} | ${kind(it.asset, it.perPlatform)} |`,
    ),
  ];
  return [
    `### ${voyenv.name} for ${platform ?? 'all platforms'}`,
    '',
    '| Repo | Tag | Asset | Programs |',
    '|---|---|---|---|',
    ...rows,
    '',
    '',
  ].join('\n');
}

function getOctokit(voyenv: Voyenv) {
  if (voyenv.token)
    return new Octokit({
      auth: voyenv.token,
      userAgent: `dxworks-cli ${_package.version}`,
    });
  else return defaultOctokit;
}
