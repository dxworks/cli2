import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzip } from '@dxworks/common';
import { zipFolder } from '../commands/package.js';

describe('zipFolder', () => {
  let dir: string;
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('zips the folder under the root name and keeps programs executable', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voyenv-zip-'));
    const src = path.join(dir, 'src');
    fs.mkdirSync(path.join(src, 'instruments', 'tool'), { recursive: true });
    fs.writeFileSync(path.join(src, 'voyager.sh'), '#!/bin/sh\n');
    fs.chmodSync(path.join(src, 'voyager.sh'), 0o755);
    fs.writeFileSync(path.join(src, 'instruments', 'tool', 'a.txt'), 'a');

    const zip = path.join(dir, 'voyager-full.zip');
    await zipFolder(src, 'voyager', zip);

    const out = path.join(dir, 'out');
    await unzip(zip, { path: out, overwriteRootDir: 'voyager' });
    expect(
      fs.readFileSync(
        path.join(out, 'voyager', 'instruments', 'tool', 'a.txt'),
        'utf-8',
      ),
    ).toBe('a');
    if (process.platform !== 'win32')
      expect(
        fs.statSync(path.join(out, 'voyager', 'voyager.sh')).mode & 0o777,
      ).toBe(0o755);
  });
});
