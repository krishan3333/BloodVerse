import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';
import { Engine } from '../src/engine.ts';
import { Session, type SessionOptions } from '../src/session.ts';

export const APP = path.resolve(import.meta.dirname, '../../..');
export const ENGINE_EXE = path.join(APP, 'bin', process.platform === 'win32' ? 'bloodverse-engine.exe' : 'bloodverse-engine');
const made: string[] = [];
const sessions: Session[] = [];

export function tempDir(name = 'repo'): string {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'bloodverse test '));
  made.push(dir);
  const root = path.join(dir, name);
  fs.mkdirSync(root);
  return root;
}

export function write(root: string, files: Record<string, string | Buffer>) {
  for (const [name, data] of Object.entries(files)) {
    const full = path.join(root, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, data);
  }
}

export function copyFixture(): string {
  const root = tempDir('mixed-repo');
  fs.cpSync(path.join(APP, 'fixtures/mixed-repo'), root, { recursive: true });
  return root;
}

export const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

export function commitAll(root: string) {
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'start');
}

export function open(root: string, options: Partial<SessionOptions> = {}): Session {
  const session = new Session({ root, engine: new Engine(ENGINE_EXE), cacheDir: path.join(path.dirname(root), 'cache'), ...options });
  sessions.push(session);
  return session;
}

export async function scanned(root: string, options: Partial<SessionOptions> = {}) {
  const session = open(root, options);
  await session.refresh();
  if (!session.graph) throw new Error(session.health().scan.error ?? 'no graph');
  return { session, graph: session.graph };
}

/** Every file's bytes and time, so a test can prove that a scan wrote nothing. */
export function snapshot(root: string): string {
  const hash = createHash('sha256');
  for (const e of fs.readdirSync(root, { recursive: true, withFileTypes: true }).sort((a, b) => (path.join(a.parentPath, a.name) < path.join(b.parentPath, b.name) ? -1 : 1))) {
    const full = path.join(e.parentPath, e.name);
    hash.update(full);
    if (e.isFile()) hash.update(fs.readFileSync(full)).update(String(fs.statSync(full).mtimeMs));
  }
  return hash.digest('hex');
}

afterAll(async () => {
  await Promise.all(sessions.splice(0).map((s) => s.close()));
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
