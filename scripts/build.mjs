import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BLOOD_VERSION, ENGINE, ROOT, bin, bloodExe, node, run, store } from './lib.mjs';

const only = process.argv[2];

function buildEngine() {
  const blood = bloodExe();
  const version = execFileSync(blood, ['--version'], { encoding: 'utf8' });
  if (!version.startsWith(`blood ${BLOOD_VERSION} `)) throw new Error(`Expected Blood ${BLOOD_VERSION}, found: ${version}`);
  fs.mkdirSync(path.dirname(ENGINE), { recursive: true });
  return run('engine build', blood, ['--db', store('build'), 'build', '--opt', '2', '-o', ENGINE], { cwd: path.join(ROOT, 'engine') });
}

const buildWeb = () => node('web build', [bin('vite', 'bin/vite.js'), 'build'], { cwd: path.join(ROOT, 'apps/web') });

const steps = [];
if (!only || only === 'engine') steps.push(buildEngine());
if (!only || only === 'web') steps.push(buildWeb());
process.exitCode = (await Promise.all(steps)).every(Boolean) ? 0 : 1;
