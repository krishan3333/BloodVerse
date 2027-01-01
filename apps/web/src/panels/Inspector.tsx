import type { GraphNode } from '@bloodverse/protocol';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useStore } from '../store.ts';
import { ANALYSIS, languageLabel, plural } from '../theme.ts';
import { FileMark } from './Sidebar.tsx';

const LIMIT = 50;

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="border-t border-line py-2">
      <h3 className="px-3 pb-1 font-semibold">{title}{count !== undefined && <span className="ml-1.5 font-normal text-muted">{count}</span>}</h3>
      {children}
    </section>
  );
}
const Quiet = ({ children }: { children: ReactNode }) => <p className="px-3 text-muted">{children}</p>;

/** A long list that starts short. */
function Rows<T>({ items, render }: { items: T[]; render: (item: T) => ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <ul>
      {(all ? items : items.slice(0, LIMIT)).map(render)}
      {!all && items.length > LIMIT && <li><button className="row text-select" onClick={() => setAll(true)}>Show all {items.length}</button></li>}
    </ul>
  );
}

function Source({ node }: { node: GraphNode }) {
  const { source, lines, detailError } = useStore();
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => { first.current?.scrollIntoView({ block: 'center' }); }, [lines, source?.nodeId]);
  if (!source) return <Quiet>{detailError ?? 'Loading'}</Quiet>;
  if (source.text === null) return <Quiet>{source.reason}</Quiet>;
  const text = source.text.endsWith('\n') ? source.text.slice(0, -1) : source.text;
  return (
    <>
      <div className="mx-3 max-h-[45vh] overflow-auto rounded border border-line bg-ground py-1 font-mono text-xs leading-[18px]" tabIndex={0} role="region" aria-label={`Source of ${node.path}`}>
        {text.split(/\r?\n/).map((line, i) => {
          const n = i + 1;
          const on = lines !== null && n >= lines[0] && n <= lines[1];
          return (
            <div key={n} ref={n === lines?.[0] ? first : undefined} className={`source-line flex w-max min-w-full ${on ? 'bg-select/20' : ''}`} data-highlighted={on || undefined}>
              <span className="sticky left-0 w-12 shrink-0 bg-ground pr-3 text-right text-muted select-none">{n}</span>
              <span className="pr-3 whitespace-pre">{line}</span>
            </div>
          );
        })}
      </div>
      {source.truncated && <Quiet>Showing the first {Math.round(source.text.length / 1024)} KB of {Math.round(source.totalBytes / 1024).toLocaleString()} KB.</Quiet>}
    </>
  );
}

export function Inspector() {
  const { selected, index, graph, impact, select } = useStore();
  const node = selected ? index?.nodes.get(selected) : undefined;
  if (!node || !index || !graph) {
    return (
      <aside aria-label="File details" className="border-l border-line bg-panel p-3 text-muted">
        <p>Select a building or a file to see its source, imports and the files that depend on it.</p>
      </aside>
    );
  }
  const imports = index.imports.get(node.id) ?? [];
  const loose = index.loose.get(node.id) ?? [];
  const dependents = index.dependents.get(node.id) ?? [];
  const problems = graph.diagnostics.filter((d) => d.path === node.path);
  const knowsImports = node.analysis === 'outline-imports';
  const name = (id: string) => index.nodes.get(id)?.path ?? id;
  const show = (line: number | null, end = line) => line !== null && select(node.id, [line, end ?? line]);
  return (
    <aside aria-label="File details" className="overflow-y-auto border-l border-line bg-panel pb-4">
      <div className="flex items-start gap-2 p-3">
        <h2 className="min-w-0 flex-1 font-mono text-sm font-semibold break-all">{node.path}</h2>
        <FileMark node={node} />
        <button className="control" aria-label="Close file details" onClick={() => select(null)}>Close</button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 px-3 pb-3 [&>dt]:text-muted">
        <dt>Language</dt><dd>{languageLabel(node.language)}</dd>
        <dt>Size</dt><dd>{node.loc === undefined ? `${node.content}, ` : `${plural(node.loc, 'line')}, `}{plural(node.bytes ?? 0, 'byte')}</dd>
        <dt>Git</dt><dd>{node.gitStatus ?? (graph.project.gitState === 'none' ? 'not a repository' : 'not available')}</dd>
        <dt>Analysis</dt><dd>{ANALYSIS[node.analysis ?? 'basic']}{node.analysisReason && <span className="block text-muted">{node.analysisReason}</span>}</dd>
      </dl>
      {problems.length > 0 && (
        <Section title="Parse errors" count={problems.length}>
          <Rows items={problems} render={(d) => (
            <li key={`${d.line}:${d.message}`}><button className="row items-baseline" onClick={() => show(d.line)}><span className="text-problem">Line {d.line}</span><span className="min-w-0">{d.message}</span></button></li>
          )} />
        </Section>
      )}
      <Section title="Source"><Source node={node} /></Section>
      <Section title="Dependents" count={dependents.length}>
        {dependents.length === 0 ? <Quiet>No scanned file imports this one.</Quiet> : (
          <Rows items={dependents} render={(e) => (
            <li key={e.id}><button className="row" title="Open the importing line" onClick={() => select(e.from, [e.evidence.line, e.evidence.line])}>
              <span className="truncate font-mono text-xs">{name(e.from)}</span><span className="ml-auto shrink-0 text-xs text-muted">line {e.evidence.line}</span>
            </button></li>
          )} />
        )}
      </Section>
      <Section title="Potential impact" count={impact?.items.length}>
        {!impact ? <Quiet>Calculating</Quiet> : impact.items.length === 0 ? <Quiet>Nothing reaches this file through static imports.</Quiet> : (
          <>
            <Quiet>{impact.direct} direct, {impact.transitive} through other files. Based on static imports, not on what runs.</Quiet>
            <Rows items={impact.items} render={(i) => (
              <li key={i.id}><button className="row" onClick={() => select(i.id)}>
                <span className="truncate font-mono text-xs">{name(i.id)}</span><span className="ml-auto shrink-0 text-xs text-muted">{i.depth === 1 ? 'direct' : `${i.depth} steps`}</span>
              </button></li>
            )} />
          </>
        )}
      </Section>
      <Section title="Imports" count={knowsImports ? imports.length + loose.length : undefined}>
        {!knowsImports ? <Quiet>Imports are not analysed for this file.</Quiet> : imports.length + loose.length === 0 ? <Quiet>This file imports nothing.</Quiet> : (
          <>
            <Rows items={imports} render={(e) => (
              <li key={e.id} className="flex">
                <button className="row" onClick={() => select(e.to)}><span className="truncate font-mono text-xs">{name(e.to)}</span></button>
                <button className="shrink-0 px-3 text-xs text-muted hover:text-ink" onClick={() => show(e.evidence.line)}>line {e.evidence.line}</button>
              </li>
            )} />
            <Rows items={loose} render={(i) => (
              <li key={`${i.line}:${i.specifier}:${i.form}`}><button className="row" onClick={() => show(i.line)}>
                <span className="truncate font-mono text-xs text-muted">{i.specifier}</span>
                <span className={`ml-auto shrink-0 rounded-sm border border-dashed px-1 text-xs ${i.outcome === 'external' ? 'border-line text-muted' : 'border-modified text-modified'}`}>
                  {i.outcome === 'external' ? 'external package' : i.outcome === 'nonliteral' ? 'computed path' : 'not resolved'}
                </span>
              </button></li>
            )} />
          </>
        )}
      </Section>
      {node.symbols && node.symbols.length > 0 && (
        <Section title="Outline" count={node.symbols.length}>
          <Rows items={node.symbols.map((s, i) => ({ ...s, key: `${i}:${s.name}` }))} render={(s) => (
            <li key={s.key}><button className="row" disabled={s.startLine === null} onClick={() => show(s.startLine, s.endLine)}>
              <span className="truncate font-mono text-xs">{s.name}</span><span className="ml-auto shrink-0 text-xs text-muted">{s.kind}{s.startLine !== null && ` ${s.startLine}–${s.endLine}`}</span>
            </button></li>
          )} />
        </Section>
      )}
    </aside>
  );
}
