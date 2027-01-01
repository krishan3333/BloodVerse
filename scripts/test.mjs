import path from 'node:path';
import { ROOT, bin, bloodExe, node, run, store } from './lib.mjs';

const only = process.argv[2];
const engine = { cwd: path.join(ROOT, 'engine') };
const suites = {
  engine: () => run('engine tests', bloodExe(), ['--db', store('test'), 'test'], engine),
  lint: () => run('engine lint', bloodExe(), ['--db', store('lint'), 'lint'], engine),
  types: () => node('types', [bin('typescript', 'bin/tsc'), '-p', '.']),
  unit: () => node('unit and integration tests', [bin('vitest', 'vitest.mjs'), 'run']),
  e2e: () => node('browser tests', [bin('@playwright/test', 'cli.js'), 'test']),
};
if (only && !suites[only]) throw new Error(`Unknown suite "${only}". Use one of: ${Object.keys(suites).join(', ')}`);
// The suites share nothing, so they run side by side. Build first: unit and browser tests use the built engine.
const results = await Promise.all((only ? [only] : Object.keys(suites)).map((name) => suites[name]()));
process.exitCode = results.every(Boolean) ? 0 : 1;
