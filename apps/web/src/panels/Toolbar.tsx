import { useEffect, useRef } from 'react';
import { api } from '../api.ts';
import { useStore } from '../store.ts';
import { languageLabel } from '../theme.ts';

async function exportGraph() {
  try {
    const url = URL.createObjectURL(await api.exportGraph());
    const link = Object.assign(document.createElement('a'), { href: url, download: 'bloodverse-graph.json' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (error) {
    useStore.setState({ notice: `The graph was not exported: ${(error as Error).message}` });
  }
}

export function Toolbar() {
  const { graph, health, index, query, language, colorBy, view, selected, showImpact, set, moveCamera } = useStore();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.matches('input, select, textarea');
      if (e.key === '/' && !typing) { e.preventDefault(); input.current?.focus(); }
      if (e.key === 'Escape') {
        if (useStore.getState().query) set({ query: '' });
        else useStore.getState().select(null);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [set]);
  const scanning = !health || health.scan.state === 'scanning';
  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2">
      <h1 className="mr-2 max-w-60 truncate text-sm font-semibold" title={health?.project}>{health?.project ?? 'BloodVerse'}</h1>
      <input
        ref={input} type="search" value={query} onChange={(e) => set({ query: e.target.value })} placeholder="Search files and symbols ( / )"
        aria-label="Search files and symbols" className="h-7 w-64 rounded border border-line bg-ground px-2 placeholder:text-muted"
      />
      <select aria-label="Language" className="control" value={language ?? ''} onChange={(e) => set({ language: e.target.value || null })}>
        <option value="">All languages</option>
        {index?.languages.map(([name, n]) => <option key={name} value={name}>{languageLabel(name)} ({n})</option>)}
      </select>
      <select aria-label="Colour by" className="control" value={colorBy} onChange={(e) => set({ colorBy: e.target.value as 'language' | 'changes' })}>
        <option value="language">Colour: language</option>
        <option value="changes">Colour: changes</option>
      </select>
      <label className="flex h-7 items-center gap-1.5 px-1">
        <input type="checkbox" className="accent-select" checked={showImpact} onChange={(e) => set({ showImpact: e.target.checked })} />
        Highlight impact
      </label>
      <span className="grow" />
      {view === 'city' && <button className="control" disabled={!selected} onClick={() => moveCamera('focus')}>Focus selection</button>}
      {view === 'city' && <button className="control" onClick={() => moveCamera('reset')}>Reset camera</button>}
      <button className="control" onClick={() => set({ view: view === 'city' ? 'list' : 'city' })}>{view === 'city' ? 'List view' : 'City view'}</button>
      <button className="control" disabled={scanning} onClick={() => void api.rescan().catch((e: Error) => set({ notice: e.message }))}>{scanning ? 'Scanning' : 'Rescan'}</button>
      <button className="control" disabled={!graph} onClick={() => void exportGraph()}>Export graph</button>
    </header>
  );
}
