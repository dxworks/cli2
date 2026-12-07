import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read package.json
const packageJsonPath = path.resolve(__dirname, '../package.json');
export const _package = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));

// DXW root folder - configurable via DXW_HOME env var, defaults to ~/.dxw
export const dxwFolder =
  process.env.DXW_HOME || path.resolve(homedir(), '.dxw');

// Plugins folder in ~/.dxw/plugins
export const pluginsFolder = path.resolve(dxwFolder, 'plugins');

// Plugins package.json path
export const pluginsPackage = path.resolve(pluginsFolder, 'package.json');

export interface PluginCommandConfig {
  command: string;
  file: string;
}

export interface PluginPackageJson {
  name?: string;
  version?: string;
  dxw?: { commands?: PluginCommandConfig[] };
  [key: string]: unknown;
}

/**
 * Get package.json for a specific plugin
 * @param module - Plugin module name
 * @returns Parsed package.json
 */
export function pluginPackageJson(module: string): PluginPackageJson {
  return JSON.parse(
    readFileSync(
      path.resolve(pluginsFolder, 'node_modules', module, 'package.json'),
      'utf-8',
    ),
  );
}

/**
 * Get the path to a file within a plugin
 * @param module - Plugin module name
 * @param file - File path within the plugin
 * @returns Full path to the file
 */
export function getPluginFile(module: string, file: string): string {
  return path.resolve(pluginsFolder, 'node_modules', module, file);
}

/**
 * Get the path to an asset file
 * @param assetName - Name of the asset
 * @returns Path to the asset
 */
export function getAssetFile(assetName: string): string {
  return path.join(__dirname, 'assets', assetName);
}
