import { describe, expect, it } from 'vitest';
import {
  hostPlatform,
  packageTargets,
  packageZipName,
  pickAsset,
  platformAssetName,
  resolvePlatform,
} from '../platform.js';
import { reportTable } from '../commands/install.js';
import { Voyenv } from '../model/voyenv.js';

describe('platform', () => {
  it('maps the host to a Voyager platform', () => {
    expect(hostPlatform('darwin', 'arm64')).toBe('macos-arm64');
    expect(hostPlatform('darwin', 'x64')).toBe('macos-x64');
    expect(hostPlatform('linux', 'arm64')).toBe('linux-arm64');
    expect(hostPlatform('win32', 'x64')).toBe('win-x64');
    expect(hostPlatform('win32', 'arm64')).toBeUndefined();
    expect(hostPlatform('freebsd', 'x64')).toBeUndefined();
    expect(hostPlatform('linux', 'ia32')).toBeUndefined();
  });

  it('resolves the --platform value', () => {
    expect(resolvePlatform(undefined)).toBeUndefined();
    expect(resolvePlatform('all')).toBeUndefined();
    expect(resolvePlatform('linux-x64')).toBe('linux-x64');
    expect(() => resolvePlatform('linux-ppc')).toThrow(/Unknown platform/);
  });

  it('names the platform zip after the asset stem', () => {
    expect(platformAssetName('honeydew.zip', 'linux-arm64')).toBe(
      'honeydew-linux-arm64.zip',
    );
    expect(platformAssetName('dx-voyager.zip', 'win-x64')).toBe(
      'dx-voyager-win-x64.zip',
    );
  });

  it('takes the platform zip when the release has it, else the asset', () => {
    const names = ['honeydew.zip', 'honeydew-macos-arm64.zip'];
    expect(pickAsset(names, 'honeydew.zip', 'macos-arm64')).toEqual({
      name: 'honeydew-macos-arm64.zip',
      perPlatform: true,
    });
    expect(pickAsset(names, 'honeydew.zip', 'win-x64')).toEqual({
      name: 'honeydew.zip',
      perPlatform: false,
    });
    expect(pickAsset(names, 'honeydew.zip')).toEqual({
      name: 'honeydew.zip',
      perPlatform: false,
    });
  });
});

describe('reportTable', () => {
  const voyenv = {
    name: 'voyager',
    voyager_version: 'v2.0.0',
    voyager_asset: 'dx-voyager.zip',
    instruments: [],
  } as Voyenv;

  it('says per repo whether only the platform programs went in', () => {
    const table = reportTable(
      'linux-x64',
      voyenv,
      { name: 'dx-voyager-linux-x64.zip', perPlatform: true },
      [
        {
          name: 'dxworks/honeydew',
          tag: 'v3.4.1-voyager',
          asset: 'honeydew.zip',
          picked: 'honeydew-linux-x64.zip',
          perPlatform: true,
        },
        {
          name: 'dxworks/insider',
          tag: 'v2.14.0-voyager',
          asset: 'insider-voyager.zip',
          picked: 'insider-voyager.zip',
          perPlatform: false,
        },
      ],
    );
    expect(table).toContain('### voyager for linux-x64');
    expect(table).toContain(
      '| dxworks/voyager (engine) | v2.0.0 | dx-voyager-linux-x64.zip | linux-x64 only |',
    );
    expect(table).toContain(
      '| dxworks/honeydew | v3.4.1-voyager | honeydew-linux-x64.zip | linux-x64 only |',
    );
    expect(table).toContain(
      '| dxworks/insider | v2.14.0-voyager | insider-voyager.zip | all platforms (no insider-voyager-linux-x64.zip) |',
    );
  });

  it('marks everything as all platforms without a platform', () => {
    const table = reportTable(
      undefined,
      voyenv,
      { name: 'dx-voyager.zip', perPlatform: false },
      [],
    );
    expect(table).toContain('### voyager for all platforms');
    expect(table).toContain('| dx-voyager.zip | all platforms |');
  });
});

describe('packages', () => {
  it('builds the all-platform package by default and every package on request', () => {
    expect(packageTargets()).toEqual(['all']);
    expect(packageTargets('all')).toEqual(['all']);
    expect(packageTargets('linux-arm64')).toEqual(['linux-arm64']);
    expect(packageTargets('every')).toEqual([
      'all',
      'win-x64',
      'linux-x64',
      'linux-arm64',
      'macos-x64',
      'macos-arm64',
    ]);
  });

  it('names the package zips as the release has them', () => {
    expect(packageZipName('all')).toBe('voyager-full.zip');
    expect(packageZipName('macos-arm64')).toBe('voyager-full-macos-arm64.zip');
  });
});
