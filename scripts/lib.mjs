import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BLOOD_VERSION = '0.0.26';
export const ENGINE = path.join(ROOT, 'bin', process.platform === 'win32' ? 'bloodverse-engine.exe' : 'bloodverse-engine');

/** Runs one program without a shell and keeps its output together, so parallel steps stay readable. */
export function run(label, command, args, options = {}) {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...options });
    let output = '';
    child.stdout?.on('data', (d) => (output += d));
    child.stderr?.on('data', (d) => (output += d));
    const done = (code) => {
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      console.log(`\n=== ${label}: ${code === 0 ? 'ok' : `FAILED (exit ${code})`} in ${seconds}s\n${output.trimEnd()}`);
      resolve(code === 0);
    };
    child.on('error', (error) => { output += String(error); done(-1); });
    child.on('close', done);
  });
}

export const node = (label, args, options) => run(label, process.execPath, args, options);
export const bin = (pkg, file) => path.join(ROOT, 'node_modules', pkg, file);

/** The Blood compiler: $BLOOD_EXE, or the first `blood` on PATH. */
export function bloodExe() {
  if (process.env.BLOOD_EXE) return process.env.BLOOD_EXE;
  const name = process.platform === 'win32' ? 'blood.exe' : 'blood';
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (path.isAbsolute(dir) && fs.existsSync(path.join(dir, name))) return path.join(dir, name);
  }
  throw new Error(`Blood ${BLOOD_VERSION} was not found on PATH. Set BLOOD_EXE to its full path.`);
}

/** A Blood store serves one command at a time, so each parallel step gets its own. */
export const store = (name) => path.join(ROOT, '.bloodverse', 'stores', name);
