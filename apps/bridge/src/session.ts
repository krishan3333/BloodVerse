import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { Registry } from '@bloodverse/adapters';
import { type ChangeSet, type Graph, type Health, type Impact, type Inventory, SCHEMA_VERSION, type SourcePreview } from '@bloodverse/protocol';
import { type Engine, EngineError, type Limits } from './engine.ts';
import { Git, type GitReport } from './git.ts';
import { ProcessError, findProgram, runProcess } from './process.ts';
import { SafeReader, SourceError, decodeText } from './source.ts';
import { Watcher } from './watcher.ts';

export const BRIDGE_VERSION = '0.1.0';
export const PREVIEW_BYTES = 256 * 1024;

export interface SessionOptions {
  root: string;
  engine: Engine;
  limits?: Partial<Limits>;
  trustBlood?: boolean;
  /** App-owned folder for the Blood store. Never inside the scanned folder. */
  cacheDir: string;
}

const noChange = (): ChangeSet => ({ added: [], changed: [], removed: [] });

/** One scanned folder: runs the pipeline, keeps the latest graph and announces new revisions. */
export class Session extends EventEmitter<{ graph: [{ revision: number; changes: ChangeSet }]; status: [] }> {
  readonly root: string;
  readonly name: string;
  graph: Graph | null = null;
  private engine: Engine;
  private limits: Limits;
  private reader: SafeReader;
  private git: Git;
  private registry: Registry;
  private watcher: Watcher | null = null;
  private inventory: Inventory | null = null;
  private lastInput = '';
  private revision = 0;
  private gitReport: GitReport = { state: 'none', reason: null, entries: [] };
  private scan: Health['scan'] = { state: 'scanning', error: null, milliseconds: null };
  private watchState: Health['watcher'] = { state: 'off', error: null };
  private lastChange = noChange();
  private engineVersion: string | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private abort = new AbortController();
  private impacts = new Map<string, Promise<Impact>>();

  constructor(options: SessionOptions) {
    super();
    this.root = fs.realpathSync.native(path.resolve(options.root));
    if (!fs.statSync(this.root).isDirectory()) throw new Error(`Not a folder: ${options.root}`);
    this.name = path.basename(this.root) || 'project';
    this.engine = options.engine;
    this.limits = { maxFiles: 10_000, maxFileBytes: 1024 * 1024, ...options.limits };
    this.reader = new SafeReader(this.root);
    this.git = new Git(this.root);
    const blood = options.trustBlood ? findProgram('blood', this.root) : null;
    this.registry = new Registry({
      blood: blood === null ? null : async (folder, args, signal) => {
        // `local` ignores a version pin in the project, which could otherwise start a download.
        const env = { ...process.env, BLOOD_TOOLCHAIN: 'local', BLOOD_OFFLINE: '1' };
        const store = path.join(options.cacheDir, 'outline-stores', Buffer.from(path.join(this.root, folder)).toString('base64url').slice(-80));
        const out = await runProcess(blood, ['--db', store, '--frozen', '--json', 'map', '--outline', ...args],
          { cwd: path.join(this.root, folder), env, signal, timeoutMs: 60_000, maxOutputBytes: 32 * 1024 * 1024 });
        return out.toString('utf8');
      },
    });
  }

  async watch() {
    const { excludedFolders } = await this.engine.policy(this.abort.signal);
    this.watchState = { state: 'watching', error: null };
    this.watcher = new Watcher(excludedFolders, () => void this.refresh());
    this.watcher.start(this.root, (error) => { this.watchState = { state: 'failed', error }; this.emit('status'); });
  }

  /** Rescans. Calls made during a scan share one more scan, so the last edit is always seen. */
  refresh(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      try {
        do { this.again = false; await this.refreshOnce(); } while (this.again && !this.abort.signal.aborted);
      } finally { this.running = null; }
    })();
    return this.running;
  }

  private async refreshOnce() {
    const { signal } = this.abort;
    const started = Date.now();
    this.scan = { ...this.scan, state: 'scanning' };
    this.emit('status');
    try {
      const [inventory, git] = await Promise.all([this.engine.scan(this.root, this.limits, signal), this.git.status(signal)]);
      this.engineVersion = inventory.engineVersion;
      const facts = await this.registry.analyze(inventory, (p) => this.readText(p), signal);
      const request = { schemaVersion: SCHEMA_VERSION, projectName: this.name, gitState: git.state, inventory, facts, git: git.entries };
      const input = JSON.stringify(request);
      this.gitReport = git;
      if (input !== this.lastInput || !this.graph) {
        const graph = await this.engine.graph({ ...request, revision: this.revision + 1 }, signal);
        const changes = this.inventory ? compare(this.inventory, inventory) : noChange();
        this.revision = graph.revision;
        this.graph = graph;
        this.inventory = inventory;
        this.lastInput = input;
        this.impacts.clear();
        if (changes.added.length + changes.changed.length + changes.removed.length > 0) this.lastChange = changes;
        this.scan = { state: 'ready', error: null, milliseconds: Date.now() - started };
        this.emit('graph', { revision: graph.revision, changes });
      } else this.scan = { state: 'ready', error: null, milliseconds: Date.now() - started };
    } catch (error) {
      if (signal.aborted) return;
      // The previous graph stays visible, and the UI is told that it is out of date.
      this.scan = { state: 'error', error: (error as Error).message, milliseconds: null };
    }
    this.emit('status');
  }

  private readText(relative: string): string | null {
    try {
      const { data, truncated } = this.reader.read(relative, this.limits.maxFileBytes);
      return truncated ? null : decodeText(data, false);
    } catch (error) {
      if (error instanceof SourceError) return null;
      throw error;
    }
  }

  /** A capped preview of an indexed file, or null for an id that is not in the current graph. */
  source(nodeId: string): SourcePreview | null {
    const node = this.graph?.nodes.find((n) => n.id === nodeId && n.kind === 'file');
    if (!node || !this.graph) return null;
    const head = { nodeId, path: node.path, revision: this.graph.revision };
    try {
      const { data, truncated, totalBytes } = this.reader.read(node.path, PREVIEW_BYTES);
      const text = decodeText(data, truncated);
      return { ...head, text, reason: text === null ? 'This is a binary file.' : null, truncated, totalBytes };
    } catch (error) {
      if (!(error instanceof SourceError)) throw error;
      return { ...head, text: null, reason: `Not shown: ${error.message}.`, truncated: false, totalBytes: 0 };
    }
  }

  impact(nodeId: string): Promise<Impact> | null {
    if (!this.graph?.nodes.some((n) => n.id === nodeId && n.kind === 'file')) return null;
    let found = this.impacts.get(nodeId);
    if (!found) {
      found = this.engine.impact(this.graph, nodeId, this.abort.signal);
      this.impacts.set(nodeId, found);
      found.catch(() => this.impacts.delete(nodeId));
    }
    return found;
  }

  health(): Health {
    return {
      bridgeVersion: BRIDGE_VERSION, engineVersion: this.engineVersion, project: this.name, revision: this.revision,
      scan: this.scan, watcher: this.watchState, git: { state: this.gitReport.state, reason: this.gitReport.reason },
      adapters: this.registry.adapters.map(({ id, languages, capability }) => ({ id, languages, capability })), lastChange: this.lastChange,
    };
  }

  async close() {
    this.watcher?.stop();
    this.abort.abort();
    await this.running?.catch(() => {});
  }
}

export function compare(before: Inventory, after: Inventory): ChangeSet {
  const old = new Map(before.files.map((f) => [f.path, f.fingerprint]));
  const changes = noChange();
  for (const file of after.files) {
    const print = old.get(file.path);
    if (print === undefined) changes.added.push(file.path);
    else if (print !== file.fingerprint) changes.changed.push(file.path);
    old.delete(file.path);
  }
  changes.removed.push(...old.keys());
  return changes;
}

export { EngineError, ProcessError };
