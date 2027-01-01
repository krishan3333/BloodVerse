// Serves one folder and rebuilds the web app on every edit. Reload the page to see a UI change.
// Restart this command after editing the bridge or the engine.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ROOT, bin } from './lib.mjs';

const children = [
  spawn(process.execPath, [bin('vite', 'bin/vite.js'), 'build', '--watch'], { cwd: path.join(ROOT, 'apps/web'), stdio: 'inherit' }),
  spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'apps/bridge/src/main.ts'), 'open', ...(process.argv.length > 2 ? process.argv.slice(2) : [ROOT])], { stdio: 'inherit' }),
];
const stop = () => children.forEach((c) => c.kill());
process.on('SIGINT', stop);
children.forEach((c) => c.on('exit', (code) => { process.exitCode ??= code ?? 0; stop(); }));
