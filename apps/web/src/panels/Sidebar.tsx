import type { GraphNode } from '@bloodverse/protocol';
import { useEffect, useMemo, useState } from 'react';
import { search, useStore } from '../store.ts';
import { DELETED, MARK, languageColor, markOf } from '../theme.ts';

export function FileMark({ node }: { node: GraphNode }) {
  const broken = useStore((s) => s.index?.errors.has(node.id) ?? false);
  const mark = markOf(node, broken);
  if (!mark) return null;
  return <span title={MARK[mark].label} aria-label={MARK[mark].label} role="img" className="shrink-0 text-xs" style={{ color: MARK[mark].color }}>{MARK[mark].glyph}</span>;
}

function FileRow({ node, text, indent = 0, hint, onOpen }: { node: GraphNode; text: string; indent?: number; hint?: string; onOpen?: () => void }) {
  const active = useStore((s) => s.selected === node.id);
  return (
    <button className={`row ${active ? 'bg-raised text-select' : ''}`} style={{ paddingLeft: 12 + indent * 14 }} aria-current={active || undefined} title={node.path} onClick={onOpen ?? (() => useStore.getState().select(node.id))}>
      <span className="size-2 shrink-0 rounded-[2px]" style={{ background: languageColor(node.language) }} aria-hidden />
      <span className="truncate font-mono text-xs">{text}</span>
      {hint && <span className="ml-auto truncate pl-2 text-xs text-muted">{hint}</span>}
      {!hint && <span className="ml-auto" />}
      <FileMark node={node} />
    </button>
  );
}

const STEP = 300;

function Folder({ id, depth, open, toggle, children }: { id: string | null; depth: number; open: Set<string>; toggle: (id: string) => void; children: Map<string | null, GraphNode[]> }) {
  const [limit, setLimit] = useState(STEP);
  const items = children.get(id) ?? [];
  return (
    <ul>
      {items.slice(0, limit).map((n) => (
        <li key={n.id}>
          {n.kind === 'file' ? <FileRow node={n} text={n.name} indent={depth} /> : (
            <>
              <button className="row" style={{ paddingLeft: 12 + depth * 14 }} aria-expanded={open.has(n.id)} onClick={() => toggle(n.id)}>
                <span aria-hidden className="w-2 text-[10px] text-muted">{open.has(n.id) ? '▾' : '▸'}</span>
                <span className="truncate font-mono text-xs">{n.name}</span>
              </button>
              {open.has(n.id) && <Folder id={n.id} depth={depth + 1} open={open} toggle={toggle} children={children} />}
            </>
          )}
        </li>
      ))}
      {items.length > limit && <li><button className="row text-select" style={{ paddingLeft: 12 + depth * 14 }} onClick={() => setLimit(limit + STEP)}>Show {Math.min(STEP, items.length - limit)} more</button></li>}
    </ul>
  );
}

function Tree() {
  const { graph, selected, index } = useStore();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const children = useMemo(() => {
    const out = new Map<string | null, GraphNode[]>();
    for (const n of graph?.nodes ?? []) out.set(n.parentId, [...(out.get(n.parentId) ?? []), n]);
    for (const list of out.values()) list.sort((a, b) => (a.kind === b.kind ? (a.name < b.name ? -1 : 1) : a.kind === 'folder' ? -1 : 1));
    return out;
  }, [graph]);
  useEffect(() => { // Open the way to a file that was selected somewhere else.
    if (!selected || !index) return;
    const parents: string[] = [];
    for (let p = index.nodes.get(selected)?.parentId; p; p = index.nodes.get(p)?.parentId) parents.push(p);
    setOpen((old) => (parents.every((p) => old.has(p)) ? old : new Set([...old, ...parents])));
  }, [selected]);
  const toggle = (id: string) => setOpen((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  return <Folder id={null} depth={0} open={open} toggle={toggle} children={children} />;
}

function Results() {
  const { index, query } = useStore();
  const found = useMemo(() => (index ? search(index, query) : []), [index, query]);
  if (found.length === 0) return <p className="px-3 py-2 text-muted">Nothing matches “{query.trim()}”.</p>;
  return (
    <ul aria-label="Search results">
      {found.map(({ node, symbol, line }) => (
        <li key={`${node.id}:${symbol ?? ''}:${line ?? ''}`}>
          <FileRow node={node} text={symbol ?? node.path} hint={symbol && node.path} onOpen={() => useStore.getState().select(node.id, line ? [line, line] : undefined)} />
        </li>
      ))}
    </ul>
  );
}

function Changes() {
  const { graph, index } = useStore();
  if (!graph || !index) return null;
  if (graph.project.gitState !== 'ok') {
    return <p className="px-3 py-2 text-muted">{graph.project.gitState === 'none' ? 'Not a Git repository, so there is no change status.' : 'Git status is not available for this folder.'}</p>;
  }
  const changed = index.files.filter((n) => n.gitStatus !== 'clean');
  if (changed.length + graph.deletedPaths.length === 0) return <p className="px-3 py-2 text-muted">No uncommitted changes.</p>;
  return (
    <ul>
      {changed.slice(0, 200).map((n) => <li key={n.id}><FileRow node={n} text={n.path} hint={n.gitStatus} /></li>)}
      {graph.deletedPaths.slice(0, 200).map((p) => (
        <li key={p} className="row text-muted hover:bg-transparent">
          <span className="truncate font-mono text-xs line-through">{p}</span>
          <span className="ml-auto pl-2 text-xs">deleted</span>
          <span style={{ color: DELETED.color }} className="text-xs" aria-hidden>{DELETED.glyph}</span>
        </li>
      ))}
      {changed.length > 200 && <li className="px-3 text-muted">and {changed.length - 200} more</li>}
    </ul>
  );
}

const Heading = ({ children }: { children: string }) => <h2 className="sticky top-0 z-10 bg-panel px-3 pt-3 pb-1 font-semibold">{children}</h2>;

export function Sidebar() {
  const { query, health } = useStore();
  const recent = health?.lastChange;
  const count = recent ? recent.added.length + recent.changed.length + recent.removed.length : 0;
  return (
    <nav aria-label="Files" className="flex min-h-0 flex-col border-r border-line bg-panel">
      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        {query.trim() ? <><Heading>Results</Heading><Results /></> : <><Heading>Files</Heading><Tree /></>}
      </div>
      <div className="max-h-[40%] overflow-y-auto border-t border-line pb-3">
        <Heading>Changes</Heading>
        {count > 0 && <p className="truncate px-3 text-xs text-muted" aria-live="polite">Last update: {recent!.added.length} added, {recent!.changed.length} changed, {recent!.removed.length} removed</p>}
        <Changes />
      </div>
    </nav>
  );
}
