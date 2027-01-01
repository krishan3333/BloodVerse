import { posix } from 'node:path';
import type { FileEntry, FileFacts, SymbolFact } from '@bloodverse/protocol';
import { type AnalysisContext, type LanguageAdapter, basic } from './types.ts';

/** Runs the Blood compiler in a scanned folder and returns its stdout. The bridge supplies this. */
export type BloodRunner = (folder: string, args: string[], signal?: AbortSignal) => Promise<string>;

interface MapRow { name: string; kind: string; file: string }

const isRow = (x: unknown): x is MapRow =>
  typeof x === 'object' && x !== null && ['name', 'kind', 'file'].every((k) => typeof (x as Record<string, unknown>)[k] === 'string');

/** Rows of `blood --json map --outline` in 0.0.26, grouped by file. They carry no line numbers. */
export function parseOutline(stdout: string): Map<string, SymbolFact[]> {
  const rows: unknown = JSON.parse(stdout);
  if (!Array.isArray(rows) || !rows.every(isRow)) throw new Error('unexpected output from blood map');
  const byFile = new Map<string, SymbolFact[]>();
  for (const row of rows) {
    const file = row.file.replaceAll('\\', '/');
    const list = byFile.get(file) ?? [];
    list.push({ name: row.name, kind: row.kind, startLine: null, endLine: null });
    byFile.set(file, list);
  }
  return byFile;
}

const UNTRUSTED = 'Blood outlines need the Blood compiler, which only runs with --trust-blood on a project you trust.';

/** Outlines only: 0.0.26 has no machine-readable import edges, so none are shown. */
export class BloodAdapter implements LanguageAdapter {
  id = 'blood';
  languages = ['blood'];
  capability: string;
  private run: BloodRunner | null;
  private cache = new Map<string, { key: string; facts: FileFacts[] }>();

  constructor(run: BloodRunner | null) {
    this.run = run;
    this.capability = run ? 'Outline from blood map (no imports, no line numbers)' : 'Basic: pass --trust-blood for outlines';
  }

  async analyze(files: FileEntry[], context: AnalysisContext): Promise<FileFacts[]> {
    if (!this.run) return files.map((f) => basic(f.path, UNTRUSTED));
    const packages = new Map<string, FileEntry[]>();
    const out: FileFacts[] = [];
    for (const file of files) {
      const home = packageFolder(file.path, context.files);
      if (home === null) out.push(basic(file.path, 'No package.blood was found above this file.'));
      else packages.set(home, [...(packages.get(home) ?? []), file]);
    }
    for (const [home, members] of packages) out.push(...(await this.outline(home, members, context)));
    return out;
  }

  private async outline(home: string, members: FileEntry[], context: AnalysisContext): Promise<FileFacts[]> {
    const key = members.map((f) => `${f.path}\0${f.fingerprint}`).join('\n');
    const cached = this.cache.get(home);
    if (cached?.key === key) return cached.facts;
    const local = (path: string) => (home === '' ? path : path.slice(home.length + 1));
    // Manifests are configuration, and blood map rejects them as sources.
    const sources = members.filter((f) => !/(^|\/)(package|workspace)\.blood$/.test(f.path));
    let facts: FileFacts[];
    try {
      const found = new Map<string, SymbolFact[]>();
      for (let i = 0; i < sources.length; i += 100) {
        const names = sources.slice(i, i + 100).map((f) => local(f.path)).filter((n) => !n.startsWith('-'));
        for (const [file, symbols] of parseOutline(await this.run!(home, names, context.signal))) found.set(file, symbols);
      }
      facts = members.map((f): FileFacts => {
        if (!sources.includes(f)) return basic(f.path, 'Blood manifest: no outline.');
        const symbols = found.get(local(f.path));
        return symbols
          ? { path: f.path, analysis: 'outline', reason: 'The Blood compiler map reports no imports or line numbers.', symbols, imports: [], diagnostics: [] }
          : basic(f.path, 'The Blood compiler map returned nothing for this file.');
      });
    } catch (error) {
      if (context.signal?.aborted) throw error;
      return members.map((f) => basic(f.path, `blood map failed: ${(error as Error).message}`.slice(0, 300)));
    }
    this.cache.set(home, { key, facts });
    return facts;
  }
}

function packageFolder(path: string, files: ReadonlySet<string>): string | null {
  for (let dir = posix.dirname(path); ; dir = posix.dirname(dir)) {
    const folder = dir === '.' ? '' : dir;
    if (files.has(folder === '' ? 'package.blood' : `${folder}/package.blood`)) return folder;
    if (folder === '') return null;
  }
}
