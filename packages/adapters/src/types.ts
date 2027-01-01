import type { FileEntry, FileFacts } from '@bloodverse/protocol';

export interface AnalysisContext {
  /** Every scanned file. An adapter may only name targets from here. */
  files: ReadonlySet<string>;
  folders: ReadonlySet<string>;
  /** Reads one scanned file as text, or returns null when it can't. Never reads anything else. */
  readText(path: string): string | null;
  signal?: AbortSignal;
}

/** Turns scanned files into facts. An adapter never runs, imports or installs scanned code. */
export interface LanguageAdapter {
  id: string;
  languages: string[];
  capability: string;
  analyze(files: FileEntry[], context: AnalysisContext): Promise<FileFacts[]>;
}

export const basic = (path: string, reason: string | null): FileFacts => ({
  path, analysis: 'basic', reason, symbols: [], imports: [], diagnostics: [],
});
