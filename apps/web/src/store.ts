import type { Graph, GraphEdge, GraphNode, Health, Impact, LooseImport, SourcePreview } from '@bloodverse/protocol';
import { create } from 'zustand';
import { ApiError, api, followEvents } from './api.ts';

/** Lookups built once per revision. */
export interface Index {
  nodes: Map<string, GraphNode>;
  files: GraphNode[];
  imports: Map<string, GraphEdge[]>;
  dependents: Map<string, GraphEdge[]>;
  loose: Map<string, LooseImport[]>;
  errors: Set<string>;
  languages: [string, number][];
}

export interface State {
  graph: Graph | null;
  index: Index | null;
  health: Health | null;
  connection: 'connecting' | 'open' | 'lost' | 'denied';
  loadError: string | null;
  selected: string | null;
  /** Lines to point at in the source panel, 1-based. */
  lines: [number, number] | null;
  source: SourcePreview | null;
  impact: Impact | null;
  detailError: string | null;
  notice: string | null;
  query: string;
  language: string | null;
  colorBy: 'language' | 'changes';
  view: 'city' | 'list';
  /** Folder the city is showing, '' for all of it. */
  focus: string;
  showImpact: boolean;
  camera: { command: 'reset' | 'focus'; at: number };
  set(change: Partial<State>): void;
  select(id: string | null, lines?: [number, number]): void;
  moveCamera(command: 'reset' | 'focus'): void;
}

export function buildIndex(graph: Graph): Index {
  const group = <T,>(items: T[], key: (t: T) => string) => {
    const out = new Map<string, T[]>();
    for (const item of items) {
      const list = out.get(key(item));
      if (list) list.push(item);
      else out.set(key(item), [item]);
    }
    return out;
  };
  const files = graph.nodes.filter((n) => n.kind === 'file');
  const counts = new Map<string, number>();
  for (const f of files) counts.set(f.language ?? 'unknown', (counts.get(f.language ?? 'unknown') ?? 0) + 1);
  return {
    nodes: new Map(graph.nodes.map((n) => [n.id, n])), files,
    imports: group(graph.edges, (e) => e.from), dependents: group(graph.edges, (e) => e.to), loose: group(graph.looseImports, (i) => i.from),
    errors: new Set(graph.diagnostics.filter((d) => d.severity === 'error').map((d) => `file:${d.path}`)),
    languages: [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)),
  };
}

export const useStore = create<State>()((set, get) => ({
  graph: null, index: null, health: null, connection: 'connecting', loadError: null, selected: null, lines: null, source: null, impact: null,
  detailError: null, notice: null, query: '', language: null, colorBy: 'language', view: 'city', focus: '', showImpact: true,
  camera: { command: 'reset', at: 0 },
  set: (change) => set(change),
  select: (id, lines) => {
    const same = id === get().selected;
    set({ selected: id, lines: lines ?? null, notice: null, ...(same ? {} : { source: null, impact: null, detailError: null }) });
    if (id && !same) void loadDetails(id);
  },
  moveCamera: (command) => set({ camera: { command, at: get().camera.at + 1 } }),
}));

/** Loads the source and impact of one file, and drops answers that arrive too late. */
async function loadDetails(id: string) {
  const revision = useStore.getState().graph?.revision;
  const current = () => useStore.getState().selected === id && useStore.getState().graph?.revision === revision;
  const keep = <T,>(work: Promise<T>, put: (value: T) => Partial<State>) =>
    work.then((value) => { if (current()) useStore.setState(put(value)); }, (error: Error) => { if (current()) useStore.setState({ detailError: error.message }); });
  await Promise.all([keep(api.source(id), (source) => ({ source, detailError: null })), keep(api.impact(id), (impact) => ({ impact }))]);
}

/** Takes a newer graph, keeping the camera and the selection when the file still exists. */
export function acceptGraph(graph: Graph) {
  const { graph: old, selected, focus, language } = useStore.getState();
  if (old && graph.revision <= old.revision) return;
  const index = buildIndex(graph);
  const change: Partial<State> = { graph, index, loadError: null };
  if (selected && !index.nodes.has(selected)) {
    Object.assign(change, { selected: null, lines: null, source: null, impact: null, notice: `${selected.slice('file:'.length)} was deleted or moved.` });
  }
  if (focus && !index.nodes.has(`folder:${focus}`)) change.focus = '';
  if (language && !index.languages.some(([name]) => name === language)) change.language = null;
  useStore.setState(change);
  if (selected && index.nodes.has(selected)) void loadDetails(selected);
}

async function loadGraph() {
  try { acceptGraph(await api.graph()); } catch (error) {
    if (error instanceof ApiError && error.status === 503) return; // The first scan is still running.
    useStore.setState({ loadError: (error as Error).message });
  }
}

export function connect(): () => void {
  return followEvents({
    graph: ({ revision }) => { if (revision > (useStore.getState().graph?.revision ?? 0)) void loadGraph(); },
    status: (health) => {
      useStore.setState({ health });
      // A restarted bridge counts from 1 again, but it also has a new token, so this is always the same run.
      if (health.revision > (useStore.getState().graph?.revision ?? 0)) void loadGraph();
    },
    connection: (connection) => useStore.setState({ connection }),
  });
}

/** Files whose path or outline matches. Path matches come first. */
export function search(index: Index, query: string, limit = 100): { node: GraphNode; symbol?: string; line?: number | null }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const paths = index.files.filter((n) => n.path.toLowerCase().includes(q))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || a.path.length - b.path.length || (a.path < b.path ? -1 : 1))
    .map((node) => ({ node }));
  const symbols = paths.length >= limit ? [] : index.files.flatMap((node) =>
    (node.symbols ?? []).filter((s) => s.name.toLowerCase().includes(q)).map((s) => ({ node, symbol: s.name, line: s.startLine })));
  return [...paths, ...symbols].slice(0, limit);
}
