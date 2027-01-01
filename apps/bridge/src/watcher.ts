import fs from 'node:fs';

/** Watches a folder tree and reports bursts of edits once, after things go quiet. */
export class Watcher {
  private handle: fs.FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;
  private firstEvent = 0;
  private excluded: ReadonlySet<string>;
  private onChange: () => void;
  quietMs = 350;
  maxWaitMs = 2000;

  constructor(excluded: Iterable<string>, onChange: () => void) {
    this.excluded = new Set([...excluded].map((n) => n.toLowerCase()));
    this.onChange = onChange;
  }

  start(root: string, onFail: (message: string) => void) {
    try {
      this.handle = fs.watch(root, { recursive: true }, (_event, name) => { if (this.matters(name)) this.touch(); });
      this.handle.on('error', (error) => { this.stop(); onFail(error.message); });
    } catch (error) {
      onFail((error as Error).message);
    }
  }

  /** A missing name means the system dropped events, so anything may have changed. */
  matters(name: string | null): boolean {
    if (name === null) return true;
    const parts = name.replaceAll('\\', '/').toLowerCase().split('/');
    // Commits and staging change Git status without touching a source file.
    if (parts[0] === '.git') return parts.length === 2 && (parts[1] === 'index' || parts[1] === 'head');
    return !parts.some((p) => this.excluded.has(p));
  }

  private touch() {
    const now = Date.now();
    if (!this.timer) this.firstEvent = now;
    else clearTimeout(this.timer);
    const wait = Math.max(0, Math.min(this.quietMs, this.firstEvent + this.maxWaitMs - now));
    this.timer = setTimeout(() => { this.timer = null; this.onChange(); }, wait);
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.handle?.close();
    this.handle = null;
  }
}
