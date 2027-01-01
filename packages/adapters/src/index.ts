import type { FileEntry, FileFacts, Inventory } from '@bloodverse/protocol';
import { BloodAdapter, type BloodRunner } from './blood.ts';
import { JsTsAdapter } from './js-ts.ts';
import { type AnalysisContext, type LanguageAdapter, basic } from './types.ts';

export type { AnalysisContext, BloodRunner, LanguageAdapter };
export { BloodAdapter, JsTsAdapter, basic };

// Data and prose formats: nothing to outline, so no "not supported yet" notice.
const PLAIN = new Set(['unknown', 'config', 'json', 'yaml', 'toml', 'markdown', 'xml', 'html', 'css']);

/** Picks an adapter per language and keeps every other file as Basic with a reason. */
export class Registry {
  private js = new JsTsAdapter();
  readonly adapters: LanguageAdapter[];

  constructor(options: { blood: BloodRunner | null }) {
    this.adapters = [this.js, new BloodAdapter(options.blood)];
  }

  async analyze(inventory: Inventory, readText: AnalysisContext['readText'], signal?: AbortSignal): Promise<FileFacts[]> {
    const context: AnalysisContext = {
      files: new Set(inventory.files.map((f) => f.path)), folders: new Set(inventory.folders), readText, signal,
    };
    this.js.setFingerprints(inventory.files);
    const facts: FileFacts[] = [];
    const groups = new Map<LanguageAdapter, FileEntry[]>(this.adapters.map((a) => [a, []]));
    for (const file of inventory.files) {
      const adapter = this.adapters.find((a) => a.languages.includes(file.language));
      if (file.content === 'large') facts.push(basic(file.path, 'The file is over the size limit, so it was not read.'));
      else if (file.content === 'unreadable') facts.push(basic(file.path, 'The file could not be read.'));
      else if (file.content === 'binary') facts.push(basic(file.path, 'Binary file.'));
      else if (adapter) groups.get(adapter)!.push(file);
      else if (!PLAIN.has(file.language)) facts.push(basic(file.path, `No analyzer for ${file.language} yet.`));
    }
    for (const [adapter, files] of groups) if (files.length > 0) facts.push(...(await adapter.analyze(files, context)));
    return facts;
  }
}
