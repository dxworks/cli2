import { Command, Option } from 'commander';
import YAML from 'yaml';
import fs from 'node:fs';
import path from 'node:path';
import { ZipArchive } from 'archiver';
import { log } from '@dxworks/common';
import { defaultVoyenvFileName } from '../constants.js';
import { Voyenv } from '../model/voyenv.js';
import {
  ALL,
  PACKAGE_CHOICES,
  packageTargets,
  packageZipName,
} from '../platform.js';
import { install } from './install.js';

export const voyenvPackage = new Command()
  .name('package')
  .description(
    'Builds Voyager release packages from the configuration file: voyager-full.zip (every platform) and voyager-full-<platform>.zip (one platform)',
  )
  .argument(
    '[voyenvFilePath]',
    'The voyenv file with the configuration of the voyager release. By default, it is voyenv.yml',
    defaultVoyenvFileName,
  )
  .addOption(
    new Option(
      '-p, --platform <platform>',
      'the package to build: all = voyager-full.zip, <platform> = voyager-full-<platform>.zip, every = all of them, current = this machine',
    )
      .choices(PACKAGE_CHOICES)
      .default(ALL),
  )
  .option('-o, --out <dir>', 'folder that gets the zips', 'dist')
  .option(
    '-r, --report <file>',
    'append a Markdown table of what went into each package to this file (e.g. $GITHUB_STEP_SUMMARY)',
  )
  .action(async (file: string, options: PackageOptions) => {
    const zips = await buildPackages(file, options);
    zips.forEach((zip) => log.info(`Package ready: ${zip}`));
    process.exit(0);
  });

export interface PackageOptions {
  platform?: string;
  out?: string;
  report?: string;
}

/** Builds each requested package in a scratch folder under `out` and zips it there; returns the zips */
export async function buildPackages(
  file: string,
  options: PackageOptions = {},
): Promise<string[]> {
  const voyenv = YAML.parse(fs.readFileSync(file, 'utf-8')) as Voyenv;
  if (!voyenv.name || voyenv.name === '.')
    throw new Error(
      `${file} needs a name: it is the root folder inside the package`,
    );
  const out = path.resolve(options.out ?? 'dist');
  fs.mkdirSync(out, { recursive: true });

  const zips: string[] = [];
  for (const target of packageTargets(options.platform)) {
    const work = fs.mkdtempSync(path.join(out, `.work-${target}-`));
    try {
      const workFile = path.join(work, defaultVoyenvFileName);
      fs.copyFileSync(file, workFile);
      const root = await install(workFile, {
        platform: target,
        report: options.report,
      });
      const zip = path.join(out, packageZipName(target));
      log.info(`Zipping ${zip}`);
      await zipFolder(root, voyenv.name, zip);
      zips.push(zip);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  }
  return zips;
}

/** Zips `folder` as `<rootName>/...`, keeping the file modes (programs stay executable) */
export async function zipFolder(
  folder: string,
  rootName: string,
  zip: string,
): Promise<void> {
  fs.rmSync(zip, { force: true });
  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(zip);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(folder, rootName);
    archive.finalize();
  });
}
