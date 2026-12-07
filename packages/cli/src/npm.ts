import { execaSync, type SyncOptions } from 'execa';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pluginsFolder, pluginsPackage } from './utils.js';

/**
 * Path to the npm CLI bundled with @dxworks/cli (pinned in package.json).
 * We run it with the current Node binary instead of whatever `npm` is on the
 * user's PATH, so plugin installs behave the same on every machine.
 */
export const npmCliPath = path.join(
  path.dirname(createRequire(import.meta.url).resolve('npm/package.json')),
  'bin',
  'npm-cli.js',
);

export interface NpmListDependency {
  version: string;
  resolved?: string;
}

export type NpmListDependencies = Record<string, NpmListDependency>;

export interface NpmListResult {
  dependencies?: NpmListDependencies;
}

export type NpmCommandOptions = Pick<SyncOptions, 'cwd' | 'stdio'>;

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf-8')) as T;
}

/**
 * List installed plugins by reading ~/.dxw/plugins from disk.
 * Equivalent to `npm ls --depth=0 --omit=dev --json`, without spawning npm.
 * Dependencies declared in package.json but missing from node_modules are skipped.
 * @param directory - Plugins folder
 */
export function list(directory = pluginsFolder): NpmListResult {
  const packageJsonPath =
    directory === pluginsFolder
      ? pluginsPackage
      : path.join(directory, 'package.json');
  if (!existsSync(packageJsonPath)) {
    return {};
  }

  const declared = Object.keys(
    readJson<{ dependencies?: Record<string, string> }>(packageJsonPath)
      .dependencies ?? {},
  );
  const lockPath = path.join(directory, 'package-lock.json');
  const lockPackages = existsSync(lockPath)
    ? (readJson<{ packages?: Record<string, { resolved?: string }> }>(lockPath)
        .packages ?? {})
    : {};

  const dependencies: NpmListDependencies = {};
  for (const name of declared) {
    const modulePackageJson = path.join(
      directory,
      'node_modules',
      name,
      'package.json',
    );
    if (!existsSync(modulePackageJson)) {
      continue;
    }
    dependencies[name] = {
      version: readJson<{ version: string }>(modulePackageJson).version,
      resolved: lockPackages[`node_modules/${name}`]?.resolved,
    };
  }

  return Object.keys(dependencies).length > 0 ? { dependencies } : {};
}

/**
 * Install a package
 * @param module - Module name (empty for all packages)
 * @param otherOptions - Additional npm install options
 * @param directory - Directory to run install in
 */
export function install(
  module = '',
  otherOptions = '',
  directory = pluginsFolder,
): void {
  npmCommand(`install ${module} ${otherOptions}`, {
    cwd: directory,
    stdio: 'inherit',
  });
}

/**
 * Uninstall a package
 * @param module - Module name
 * @param otherOptions - Additional npm uninstall options
 * @param directory - Directory to run uninstall in
 */
export function uninstall(
  module: string,
  otherOptions = '',
  directory = pluginsFolder,
): void {
  npmCommand(`uninstall ${module} ${otherOptions}`, {
    cwd: directory,
    stdio: 'inherit',
  });
}

/**
 * Update packages
 * @param module - Module name (empty for all packages)
 * @param otherOptions - Additional npm update options
 * @param directory - Directory to run update in
 */
export function update(
  module = '',
  otherOptions = '',
  directory = pluginsFolder,
): void {
  npmCommand(`update ${module} ${otherOptions}`, {
    cwd: directory,
    stdio: 'inherit',
  });
}

/**
 * Check for outdated packages
 * @param directory - Directory to check
 */
export function outdated(directory = pluginsFolder): void {
  try {
    npmCommand('outdated', {
      cwd: directory,
      stdio: 'inherit',
    });
  } catch {
    // Ignore errors (npm outdated returns non-zero if packages are outdated)
  }
}

/**
 * Link a package
 * @param module - Module name (empty to link current directory)
 * @param otherOptions - Additional npm link options
 * @param directory - Directory to run link in
 */
export function link(
  module = '',
  otherOptions = '',
  directory = pluginsFolder,
): void {
  npmCommand(`link ${module} ${otherOptions}`, {
    cwd: directory,
    stdio: 'inherit',
  });
}

/**
 * Execute an npm command
 * @param args - Command arguments
 * @param options - Execution options
 * @returns Command output
 */
export function npmCommand(args: string, options?: NpmCommandOptions): string {
  const defaultOptions: NpmCommandOptions = {
    cwd: pluginsFolder,
  };

  const mergedOptions = { ...defaultOptions, ...options };

  const result = execaSync(
    process.execPath,
    [npmCliPath, ...args.split(' ').filter(Boolean)],
    mergedOptions,
  );
  return typeof result.stdout === 'string' ? result.stdout : '';
}

export const npm = {
  list,
  install,
  npmCommand,
  update,
  outdated,
  uninstall,
  link,
};
