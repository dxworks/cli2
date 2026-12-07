import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const mockExecaSync = vi.fn((..._args: unknown[]) => ({ stdout: '' }));

vi.mock('execa', () => ({
  execaSync: mockExecaSync,
}));

const npmModule = await import('../npm.js');

function writeJson(file: string, data: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data));
}

describe('npm', () => {
  let dir: string;

  beforeEach(() => {
    vi.clearAllMocks();
    dir = mkdtempSync(path.join(tmpdir(), 'dxw-npm-test-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  describe('npmCliPath', () => {
    it('points to the npm CLI bundled with @dxworks/cli', () => {
      expect(npmModule.npmCliPath).toMatch(
        /node_modules[\\/]npm[\\/]bin[\\/]npm-cli\.js$/,
      );
    });
  });

  describe('npmCommand', () => {
    it('runs the bundled npm with the current node binary, not npm from PATH', () => {
      npmModule.npmCommand('install @dxworks/a --save', { cwd: dir });

      expect(mockExecaSync).toHaveBeenCalledWith(
        process.execPath,
        [npmModule.npmCliPath, 'install', '@dxworks/a', '--save'],
        { cwd: dir },
      );
    });
  });

  describe('list', () => {
    it('returns no dependencies when the plugins folder is not initialized', () => {
      expect(npmModule.list(dir)).toEqual({});
    });

    it('returns no dependencies when no plugins are installed', () => {
      writeJson(path.join(dir, 'package.json'), { dependencies: {} });

      expect(npmModule.list(dir).dependencies).toBeUndefined();
    });

    it('reads installed versions from node_modules and resolved from the lockfile', () => {
      writeJson(path.join(dir, 'package.json'), {
        dependencies: {
          '@dxworks/a': '^1.0.0',
          '@dxworks/b': '^2.0.0',
          '@dxworks/missing': '^3.0.0',
        },
      });
      writeJson(path.join(dir, 'node_modules/@dxworks/a/package.json'), {
        version: '1.2.3',
      });
      writeJson(path.join(dir, 'node_modules/@dxworks/b/package.json'), {
        version: '2.0.1',
      });
      writeJson(path.join(dir, 'package-lock.json'), {
        packages: {
          'node_modules/@dxworks/a': {
            resolved: 'https://registry.npmjs.org/@dxworks/a/-/a-1.2.3.tgz',
          },
        },
      });

      expect(npmModule.list(dir)).toEqual({
        dependencies: {
          '@dxworks/a': {
            version: '1.2.3',
            resolved: 'https://registry.npmjs.org/@dxworks/a/-/a-1.2.3.tgz',
          },
          '@dxworks/b': { version: '2.0.1', resolved: undefined },
        },
      });
    });
  });

  describe('outdated', () => {
    it('does not throw when npm exits with a non-zero code', () => {
      mockExecaSync.mockImplementationOnce(() => {
        throw new Error('exit code 1');
      });

      expect(() => npmModule.outdated(dir)).not.toThrow();
    });
  });

  describe('npm object', () => {
    it('exports all package operations', () => {
      expect(Object.keys(npmModule.npm).sort()).toEqual(
        [
          'install',
          'link',
          'list',
          'npmCommand',
          'outdated',
          'uninstall',
          'update',
        ].sort(),
      );
    });
  });
});
