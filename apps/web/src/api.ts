import { type Graph, type Health, type Impact, type SourcePreview, graph, health, impact, sourcePreview } from '@bloodverse/protocol';

const KEY = 'bloodverse-token';

/** Takes the token out of the address bar, and keeps it for reloads of this tab only. */
function readToken(): string {
  const found = /^#token=([\w-]+)$/.exec(location.hash)?.[1];
  if (found) {
    sessionStorage.setItem(KEY, found);
    history.replaceState(null, '', location.pathname);
  }
  return found ?? sessionStorage.getItem(KEY) ?? '';
}
const token = readToken();

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(path, { ...init, headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new ApiError(res.status, body?.error?.message ?? `The local server answered ${res.status}.`);
  }
  return res;
}
const get = async (path: string): Promise<unknown> => (await request(path)).json();

export const api = {
  graph: async (): Promise<Graph> => graph.parse(await get('/api/graph')),
  source: async (id: string): Promise<SourcePreview> => sourcePreview.parse(await get(`/api/source/${encodeURIComponent(id)}`)),
  impact: async (id: string): Promise<Impact> => impact.parse(await get(`/api/impact/${encodeURIComponent(id)}`)),
  rescan: () => request('/api/rescan', { method: 'POST' }),
  exportGraph: async () => (await request('/api/export')).blob(),
};

export interface EventHandlers {
  graph(event: { revision: number }): void;
  status(health: Health): void;
  connection(state: 'open' | 'lost' | 'denied'): void;
}

/** Follows /api/events with fetch, because EventSource cannot send the token header. */
export function followEvents(on: EventHandlers): () => void {
  const stop = new AbortController();
  void (async () => {
    while (!stop.signal.aborted) {
      try {
        const res = await request('/api/events', { signal: stop.signal });
        on.connection('open');
        const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
        let text = '';
        for (let part = await reader.read(); !part.done; part = await reader.read()) {
          text += part.value;
          for (let end = text.indexOf('\n\n'); end >= 0; end = text.indexOf('\n\n')) {
            const block = text.slice(0, end);
            text = text.slice(end + 2);
            const name = /^event: (.*)$/m.exec(block)?.[1];
            const data = /^data: (.*)$/m.exec(block)?.[1];
            if (name === 'graph' && data) on.graph(JSON.parse(data) as { revision: number });
            if (name === 'status' && data) on.status(health.parse(JSON.parse(data)));
          }
        }
      } catch (error) {
        if (stop.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) return on.connection('denied');
      }
      on.connection('lost');
      await new Promise((r) => setTimeout(r, 1500));
    }
  })();
  return () => stop.abort();
}
