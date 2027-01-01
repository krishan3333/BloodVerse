import { Component, type ReactNode, Suspense, lazy, useEffect } from 'react';
import { Inspector } from './panels/Inspector.tsx';
import { ListView } from './panels/ListView.tsx';
import { Sidebar } from './panels/Sidebar.tsx';
import { StatusStrip } from './panels/StatusStrip.tsx';
import { Toolbar } from './panels/Toolbar.tsx';
import { connect, useStore } from './store.ts';

const City = lazy(() => import('./City.tsx').then((m) => ({ default: m.City })));

/** Shows the list when the city can't draw, for example without WebGL. */
class CityBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { useStore.setState({ view: 'list', notice: 'The 3D city could not start in this browser, so the list is shown instead.' }); }
  render() { return this.state.failed ? null : this.props.children; }
}

const Message = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="absolute inset-0 grid place-content-center p-6 text-center">
    <p className="text-base font-semibold">{title}</p>
    {children && <p className="mx-auto mt-1 max-w-md text-muted">{children}</p>}
  </div>
);

function Main() {
  const { graph, health, connection, loadError, view } = useStore();
  if (!graph) {
    if (connection === 'denied') return <Message title="This link has expired">Each launch makes a new private link. Open the one printed in the terminal.</Message>;
    if (loadError ?? health?.scan.error) return <Message title="The project could not be scanned">{loadError ?? health?.scan.error}</Message>;
    return <Message title="Scanning the project" />;
  }
  if (graph.stats.files === 0) return <Message title="No files to show">{graph.stats.skipped > 0 ? 'Everything in this folder is ignored or excluded.' : 'This folder is empty. Files appear here as you add them.'}</Message>;
  if (view === 'list') return <ListView />;
  return <CityBoundary><Suspense fallback={<Message title="Building the city" />}><City /></Suspense></CityBoundary>;
}

function Banner() {
  const { graph, health, notice, loadError, set } = useStore();
  const stale = graph && (loadError ?? health?.scan.error);
  const text = stale ? `The last scan failed, so this view may be out of date. ${stale}` : notice
    ?? (graph?.stats.truncated ? `Only the first ${graph.stats.files.toLocaleString()} files were indexed. Restart with a higher --max-files to see more.` : null);
  if (!text) return null;
  return (
    <div role="status" className="absolute right-3 bottom-3 left-3 z-30 mx-auto flex w-fit max-w-xl items-center gap-3 rounded border border-modified bg-panel px-3 py-2">
      <span>{text}</span>
      {!stale && notice && <button className="control" onClick={() => set({ notice: null })}>Dismiss</button>}
    </div>
  );
}

export function App() {
  useEffect(connect, []);
  return (
    <div className="grid h-full grid-rows-[auto_1fr_auto]">
      <Toolbar />
      <div className="grid min-h-0 grid-cols-[minmax(180px,260px)_minmax(0,1fr)_minmax(260px,380px)]">
        <Sidebar />
        <main className="relative min-w-0 overflow-hidden"><Main /><Banner /></main>
        <Inspector />
      </div>
      <StatusStrip />
    </div>
  );
}
