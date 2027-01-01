import type { GitState, GitStatus } from '@bloodverse/protocol';
import { ProcessError, findProgram, runProcess } from './process.ts';

export interface GitReport { state: GitState; reason: string | null; entries: { path: string; status: GitStatus }[] }

const none = (reason: string): GitReport => ({ state: 'none', reason, entries: [] });
const unavailable = (reason: string): GitReport => ({ state: 'unavailable', reason, entries: [] });

/** Parses `git status --porcelain=v2 -z`. Paths are relative to the repository, so `prefix` is cut. */
export function parseStatus(output: string, prefix: string): GitReport['entries'] {
  const fields = output.split('\0');
  const entries: GitReport['entries'] = [];
  const add = (path: string, status: GitStatus) => { if (path.startsWith(prefix)) entries.push({ path: path.slice(prefix.length), status }); };
  const after = (line: string, spaces: number) => {
    let at = -1;
    for (let i = 0; i < spaces; i++) at = line.indexOf(' ', at + 1);
    return line.slice(at + 1);
  };
  for (let i = 0; i < fields.length; i++) {
    const line = fields[i]!;
    const xy = line.slice(2, 4);
    if (line.startsWith('? ')) add(line.slice(2), 'untracked');
    else if (line.startsWith('u ')) add(after(line, 10), 'conflicted');
    else if (line.startsWith('1 ')) add(after(line, 8), xy.includes('D') ? 'deleted' : xy[0] === 'A' ? 'added' : 'modified');
    else if (line.startsWith('2 ')) {
      add(after(line, 9), xy[1] === 'D' ? 'deleted' : 'renamed');
      const old = fields[++i];
      if (old && xy[0] === 'R') add(old, 'deleted');
    }
  }
  return entries;
}

/**
 * Read-only status. A scanned repository's own config can name programs to run, so its monitor,
 * hooks and filters are switched off, and the optional index refresh (a write) is disabled.
 */
export class Git {
  private root: string;
  private exe: string | null;
  constructor(root: string, exe = findProgram('git', root)) {
    this.root = root;
    this.exe = exe;
  }

  private run(args: string[], config: [string, string][], signal?: AbortSignal) {
    const all: [string, string][] = [['core.fsmonitor', 'false'], ['core.hooksPath', '/dev/null'], ['core.untrackedCache', 'false'], ...config];
    const env: NodeJS.ProcessEnv = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: String(all.length), LC_ALL: 'C' };
    for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[name];
    all.forEach(([key, value], i) => { env[`GIT_CONFIG_KEY_${i}`] = key; env[`GIT_CONFIG_VALUE_${i}`] = value; });
    return runProcess(this.exe!, args, { cwd: this.root, env, signal, timeoutMs: 20_000, maxOutputBytes: 64 * 1024 * 1024 });
  }

  async status(signal?: AbortSignal): Promise<GitReport> {
    if (!this.exe) return unavailable('Git was not found on PATH.');
    try {
      const prefix = (await this.run(['rev-parse', '--show-prefix'], [], signal)).toString().replace(/\r?\n$/, '');
      const listed = (await this.run(['config', '--list', '--show-scope', '--name-only', '-z'], [], signal)).toString().split('\0');
      const off: [string, string][] = [];
      for (let i = 0; i + 1 < listed.length; i += 2) {
        const filter = /^filter\.(.+)\.[^.]+$/s.exec(listed[i + 1]!)?.[1];
        if (filter && (listed[i] === 'local' || listed[i] === 'worktree')) {
          off.push([`filter.${filter}.clean`, ''], [`filter.${filter}.smudge`, ''], [`filter.${filter}.process`, ''], [`filter.${filter}.required`, 'false']);
        }
      }
      const out = await this.run(
        ['status', '--porcelain=v2', '-z', '--untracked-files=all', '--ignore-submodules=all', '--', '.', ':(exclude,glob)**/node_modules/**'], off, signal);
      return { state: 'ok', reason: null, entries: parseStatus(out.toString(), prefix) };
    } catch (error) {
      if (!(error instanceof ProcessError) || error.kind === 'cancelled') throw error;
      if (/not a git repository/i.test(error.message)) return none('This folder is not in a Git repository.');
      return unavailable(error.message.slice(0, 300));
    }
  }
}
