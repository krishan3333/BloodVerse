import { useStore } from '../store.ts';
import { DELETED, MARK, plural } from '../theme.ts';

const WATCH = { watching: 'Watching for changes', off: 'Not watching', failed: 'Watching failed. Use Rescan.' };

export function StatusStrip() {
  const { graph, health, index, connection } = useStore();
  const s = graph?.stats;
  const by = s?.skippedBy;
  return (
    <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-panel px-3 py-1 text-xs text-muted">
      {s && <span>{plural(s.files, 'file')}, {plural(s.edges, 'import link')}</span>}
      {s && by && (
        <span title={`Ignored by .gitignore: ${by.ignored}\nBuild and dependency folders: ${by.excluded}\nSecret-looking names: ${by.denied}\nLinks: ${by.links}\nSpecial files: ${by.special}`}>{s.skipped.toLocaleString()} skipped</span>
      )}
      {s && s.unresolvedImports > 0 && <span>{plural(s.unresolvedImports, 'unresolved import')}</span>}
      {graph && graph.notes.length > 0 && <span className="text-modified" title={graph.notes.map((n) => `${n.path}: ${n.reason}`).join('\n')}>{plural(graph.notes.length, 'path')} could not be read</span>}
      {index && <span>{plural(index.languages.length, 'language')}</span>}
      {health?.scan.milliseconds != null && <span>Scanned in {health.scan.milliseconds.toLocaleString()} ms</span>}
      {graph && <span data-testid="revision">Revision {graph.revision}</span>}
      <span className="flex gap-3">
        {[...Object.values(MARK), DELETED].map((m) => <span key={m.label}><span aria-hidden style={{ color: m.color }}>{m.glyph}</span> {m.label}</span>)}
      </span>
      <span className="grow" />
      <span className={connection === 'lost' || health?.watcher.state === 'failed' ? 'text-modified' : ''}>
        {connection === 'lost' ? 'Connection lost. Retrying.' : health ? WATCH[health.watcher.state] : 'Connecting'}
      </span>
    </footer>
  );
}
