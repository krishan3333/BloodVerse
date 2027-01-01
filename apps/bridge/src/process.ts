import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export type ProcessFailure = 'missing' | 'exit' | 'timeout' | 'output-limit' | 'cancelled';

export class ProcessError extends Error {
  kind: ProcessFailure;
  exitCode: number | null;
  constructor(kind: ProcessFailure, message: string, exitCode: number | null = null) {
    super(message);
    this.kind = kind;
    this.exitCode = exitCode;
  }
}

export interface RunOptions {
  cwd?: string;
  input?: string;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxOutputBytes?: number;
}

/** Runs one program without a shell. Fails on a nonzero exit, a timeout, too much output or a cancel. */
export function runProcess(exe: string, args: string[], options: RunOptions = {}): Promise<Buffer> {
  const { timeoutMs = 60_000, maxOutputBytes = 256 * 1024 * 1024, signal } = options;
  const name = path.basename(exe);
  return new Promise((resolve, reject) => {
    if (!path.isAbsolute(exe)) return reject(new ProcessError('missing', `${name}: an absolute program path is required`));
    if (signal?.aborted) return reject(new ProcessError('cancelled', `${name} was cancelled`));
    const child = spawn(exe, args, { cwd: options.cwd, env: options.env ?? process.env, windowsHide: true, shell: false });
    const chunks: Buffer[] = [];
    let size = 0;
    let stderr = '';
    let failure: ProcessError | null = null;
    const stop = (error: ProcessError) => { failure ??= error; child.kill('SIGKILL'); };
    const timer = setTimeout(() => stop(new ProcessError('timeout', `${name} took longer than ${timeoutMs} ms`)), timeoutMs);
    const onAbort = () => stop(new ProcessError('cancelled', `${name} was cancelled`));
    signal?.addEventListener('abort', onAbort, { once: true });
    const finish = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); };
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxOutputBytes) stop(new ProcessError('output-limit', `${name} wrote more than ${maxOutputBytes} bytes`));
      else chunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => { if (stderr.length < 4000) stderr += chunk.toString(); });
    child.stdin.on('error', () => {}); // The exit status explains a program that stopped reading.
    child.on('error', (error) => { finish(); reject(failure ?? new ProcessError('missing', `${name} could not start: ${error.message}`)); });
    child.on('close', (code) => {
      finish();
      if (failure) reject(failure);
      else if (code !== 0) reject(new ProcessError('exit', `${name} exited with ${code}: ${stderr.trim().slice(0, 500)}`, code));
      else resolve(Buffer.concat(chunks));
    });
    child.stdin.end(options.input ?? '');
  });
}

/**
 * Finds a program on PATH as an absolute path. Windows would look in the working folder first, so a
 * scanned repository could supply its own git.exe; entries that are relative or inside it are skipped.
 */
export function findProgram(name: string, scannedRoot: string, pathVar = process.env.PATH ?? process.env.Path ?? ''): string | null {
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  for (const dir of pathVar.split(path.delimiter)) {
    if (!path.isAbsolute(dir) || isInside(scannedRoot, dir)) continue;
    const full = path.join(dir, file);
    try { if (fs.statSync(full).isFile()) return full; } catch { /* not in this folder */ }
  }
  return null;
}

export function isInside(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}
