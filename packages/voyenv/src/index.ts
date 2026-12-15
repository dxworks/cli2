#!/usr/bin/env node

import { voyenvCommand } from './voyenv.js';

// Awaited so that an operation that never finishes (e.g. a dropped download) exits non-zero
await voyenvCommand.parseAsync(process.argv);
