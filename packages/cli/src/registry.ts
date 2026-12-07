/**
 * Read-only queries against the public npm registry.
 *
 * These go straight to registry.npmjs.org over HTTP instead of shelling out to
 * `npm info`, so they do not depend on the npm version installed on the user's
 * machine (npm 12 changed the shape of `npm info --json`) and can run in
 * parallel instead of spawning one npm process per plugin.
 */

export const NPM_REGISTRY_URL = 'https://registry.npmjs.org';

const REQUEST_TIMEOUT_MS = 15_000;

export interface PackageManifest {
  name: string;
  version: string;
  description?: string;
}

function packageUrl(name: string): string {
  // Scoped names must keep the leading @ but encode the slash: @scope%2Fname
  return `${NPM_REGISTRY_URL}/${name.replace('/', '%2F')}`;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(
      `GET ${url} failed: ${response.status} ${response.statusText}`,
    );
  }
  return (await response.json()) as T;
}

/**
 * Fetch the manifest of the version tagged `latest` for a package.
 * @param name - Package name, e.g. `@dxworks/voyenv`
 */
export function fetchLatestManifest(name: string): Promise<PackageManifest> {
  return getJson<PackageManifest>(`${packageUrl(name)}/latest`);
}

export const registry = {
  fetchLatestManifest,
};
