import { useMemo, useState } from 'react';
import { search, useStore } from '../store.ts';
import { ANALYSIS, languageLabel } from '../theme.ts';
import { FileMark } from './Sidebar.tsx';

const STEP = 200;

/** The same files as the city, as a table for keyboards and screen readers. */
export function ListView() {
  const { index, language, query, selected, select } = useStore();
  const [limit, setLimit] = useState(STEP);
  const files = useMemo(() => {
    const all = !index ? [] : query.trim() ? [...new Set(search(index, query, 1000).map((r) => r.node))] : index.files;
    return language ? all.filter((n) => n.language === language) : all;
  }, [index, language, query]);
  if (!index) return null;
  return (
    <div className="absolute inset-0 overflow-auto">
      <table className="w-full text-left [&_td]:px-3 [&_td]:py-0.5 [&_th]:px-3 [&_th]:py-1.5 [&_th]:font-semibold">
        <caption className="sr-only">Files in this project</caption>
        <thead className="sticky top-0 bg-panel"><tr><th>File</th><th>Language</th><th className="text-right">Lines</th><th className="text-right">Imports</th><th className="text-right">Dependents</th><th>Git</th><th>Analysis</th></tr></thead>
        <tbody>
          {files.slice(0, limit).map((n) => (
            <tr key={n.id} className={`border-t border-line/50 ${n.id === selected ? 'bg-raised' : ''}`}>
              <td><button className="text-left font-mono text-xs break-all hover:text-select" aria-current={n.id === selected || undefined} onClick={() => select(n.id)}>{n.path}</button></td>
              <td>{languageLabel(n.language)}</td>
              <td className="text-right tabular-nums">{n.loc?.toLocaleString() ?? n.content}</td>
              <td className="text-right tabular-nums">{n.analysis === 'outline-imports' ? (index.imports.get(n.id)?.length ?? 0) : '–'}</td>
              <td className="text-right tabular-nums">{index.dependents.get(n.id)?.length ?? 0}</td>
              <td><FileMark node={n} /> {n.gitStatus ?? '–'}</td>
              <td>{ANALYSIS[n.analysis ?? 'basic']}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {files.length > limit && <button className="control m-3" onClick={() => setLimit(limit + STEP)}>Show {Math.min(STEP, files.length - limit)} more of {files.length.toLocaleString()}</button>}
      {files.length === 0 && <p className="p-3 text-muted">No files match.</p>}
    </div>
  );
}
