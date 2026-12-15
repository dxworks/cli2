/**
 * Target platforms of a Voyager package. A release may hold, next to its all-platform zip
 * `<stem>.zip`, one zip per platform `<stem>-<platform>.zip` with only that platform's programs.
 * `voyenv install --platform <platform>` takes the platform zip when the release has one and
 * falls back to the all-platform zip otherwise (platform-independent instruments, older releases).
 */
export const PLATFORMS = [
  'win-x64',
  'linux-x64',
  'linux-arm64',
  'macos-x64',
  'macos-arm64',
] as const;

export type Platform = (typeof PLATFORMS)[number];

/** `all` = every platform's programs (the all-platform zips), as without --platform */
export const ALL = 'all';
/** `current` = the platform voyenv runs on */
export const CURRENT = 'current';

export const PLATFORM_CHOICES = [ALL, CURRENT, ...PLATFORMS];

/** The platform this process runs on, or undefined when no Voyager package exists for it */
export function hostPlatform(
  os: string = process.platform,
  arch: string = process.arch,
): Platform | undefined {
  const osPart = { win32: 'win', linux: 'linux', darwin: 'macos' }[os];
  if (!osPart || (arch !== 'x64' && arch !== 'arm64')) return undefined;
  const platform = `${osPart}-${arch}`;
  return (PLATFORMS as readonly string[]).includes(platform)
    ? (platform as Platform)
    : undefined;
}

/** The --platform value as a platform, or undefined for `all` and no value */
export function resolvePlatform(value?: string): Platform | undefined {
  if (value === undefined || value === ALL) return undefined;
  if (value === CURRENT) {
    const host = hostPlatform();
    if (!host)
      throw new Error(
        `No Voyager package for this machine (${process.platform}-${process.arch}); pass one of ${PLATFORMS.join(', ')}`,
      );
    return host;
  }
  if (!(PLATFORMS as readonly string[]).includes(value))
    throw new Error(
      `Unknown platform ${value}; use one of ${PLATFORM_CHOICES.join(', ')}`,
    );
  return value as Platform;
}

/** `<stem>-<platform>.zip` for `<stem>.zip` */
export function platformAssetName(asset: string, platform: Platform): string {
  return `${asset.replace(/\.zip$/, '')}-${platform}.zip`;
}

export interface PickedAsset {
  /** The asset to download */
  name: string;
  /** true when it holds only the target platform's programs */
  perPlatform: boolean;
}

/** The release's platform zip for `asset` when it has one, else `asset` itself */
export function pickAsset(
  assetNames: string[],
  asset: string,
  platform?: Platform,
): PickedAsset {
  if (platform) {
    const candidate = platformAssetName(asset, platform);
    if (assetNames.includes(candidate))
      return { name: candidate, perPlatform: true };
  }
  return { name: asset, perPlatform: false };
}

/** `every` = one package per entry of PACKAGES */
export const EVERY = 'every';

/** The packages of a Voyager release: the all-platform one and one per platform */
export const PACKAGES = [ALL, ...PLATFORMS] as const;

export type PackageTarget = (typeof PACKAGES)[number];

export const PACKAGE_CHOICES = [EVERY, CURRENT, ...PACKAGES];

/** The packages to build for a `voyenv package --platform` value */
export function packageTargets(value: string = ALL): PackageTarget[] {
  if (value === EVERY) return [...PACKAGES];
  return [resolvePlatform(value) ?? ALL];
}

/** voyager-full.zip for `all`, voyager-full-<platform>.zip for a platform */
export function packageZipName(target: PackageTarget): string {
  return target === ALL ? 'voyager-full.zip' : `voyager-full-${target}.zip`;
}
