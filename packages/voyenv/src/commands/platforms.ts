import { Command } from 'commander';
import { PACKAGES } from '../platform.js';

export const voyenvPlatforms = new Command()
  .name('platforms')
  .description(
    'Lists the packages of a Voyager release (all, then one per platform), for `voyenv package --platform`',
  )
  .option('--json', 'print a JSON array (e.g. for a GitHub Actions matrix)')
  .action((options: { json?: boolean }) => {
    console.log(options.json ? JSON.stringify(PACKAGES) : PACKAGES.join('\n'));
  });
