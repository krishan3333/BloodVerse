import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { Session } from './session.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json',
};
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export interface RunningServer { url: string; port: number; token: string; close(): Promise<void> }

/** Lists the built UI up front, so a request path is only ever a lookup key. */
function loadAssets(dir: string): Map<string, string> {
  const assets = new Map<string, string>();
  if (!fs.existsSync(path.join(dir, 'index.html'))) return assets;
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = path.join(entry.parentPath, entry.name);
    assets.set(`/${path.relative(dir, full).split(path.sep).join('/')}`, full);
  }
  assets.set('/', path.join(dir, 'index.html'));
  return assets;
}

/** Serves the UI and API on 127.0.0.1 only. Every API call needs this run's random token. */
export function startServer(session: Session, options: { port?: number; webDir: string }): Promise<RunningServer> {
  const token = randomBytes(32).toString('base64url');
  const expected = Buffer.from(`Bearer ${token}`);
  const streams = new Set<http.ServerResponse>();
  let assets = loadAssets(options.webDir);
  let port = 0;

  const send = (res: http.ServerResponse, status: number, body: unknown, extra: http.OutgoingHttpHeaders = {}) => {
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...extra });
    res.end(JSON.stringify(body));
  };
  const fail = (res: http.ServerResponse, status: number, code: string, message: string) => send(res, status, { error: { code, message } });
  const broadcast = (event: string, data: unknown) => {
    for (const res of streams) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const onGraph = (e: unknown) => broadcast('graph', e);
  const onStatus = () => broadcast('status', session.health());
  session.on('graph', onGraph);
  session.on('status', onStatus);

  const handle = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    // A wrong Host means DNS rebinding; a wrong Origin means another site is calling.
    if (!hosts.includes(req.headers.host ?? '')) return fail(res, 403, 'bad_host', 'Unexpected Host header.');
    if (req.headers.origin !== undefined && !hosts.some((h) => req.headers.origin === `http://${h}`)) return fail(res, 403, 'bad_origin', 'Unexpected Origin header.');
    const pathname = (req.url ?? '/').split('?')[0]!;

    if (!pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'method', 'Only GET is supported here.');
      if (assets.size === 0 || (pathname === '/' && !fs.existsSync(assets.get('/')!)) || !assets.has(pathname)) assets = loadAssets(options.webDir);
      const file = assets.get(pathname);
      if (!file) return fail(res, 404, 'not_found', assets.size ? 'No such page.' : 'The web app is not built. Run: npm run build:web');
      const body = await fs.promises.readFile(file);
      res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      return void res.end(req.method === 'HEAD' ? undefined : body);
    }

    const given = Buffer.from(req.headers.authorization ?? '');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return fail(res, 401, 'unauthorized', 'Missing or wrong session token.');
    const route = `${req.method} ${pathname}`;
    const idFrom = (prefix: string) => {
      if (!route.startsWith(prefix)) return null;
      try { return decodeURIComponent(route.slice(prefix.length)); } catch { return ''; }
    };

    if (route === 'GET /api/health') return send(res, 200, session.health());
    if (route === 'POST /api/rescan') {
      void session.refresh();
      return send(res, 202, { accepted: true });
    }
    if (route === 'GET /api/events') {
      res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`event: status\ndata: ${JSON.stringify(session.health())}\n\n`);
      streams.add(res);
      // The request closes as soon as its empty body is read; the response closes when the page leaves.
      res.on('close', () => streams.delete(res));
      return;
    }
    if (route === 'GET /api/graph' || route === 'GET /api/export') {
      if (!session.graph) return fail(res, 503, 'no_graph', session.health().scan.error ?? 'The first scan has not finished.');
      const extra = route.endsWith('export') ? { 'Content-Disposition': 'attachment; filename="bloodverse-graph.json"' } : {};
      return send(res, 200, session.graph, extra);
    }
    const sourceId = idFrom('GET /api/source/');
    if (sourceId !== null) {
      const preview = session.source(sourceId);
      return preview ? send(res, 200, preview) : fail(res, 404, 'unknown_node', 'No indexed file has that id.');
    }
    const impactId = idFrom('GET /api/impact/');
    if (impactId !== null) {
      const result = session.impact(impactId);
      return result ? send(res, 200, await result) : fail(res, 404, 'unknown_node', 'No indexed file has that id.');
    }
    return fail(res, 404, 'not_found', 'No such API route.');
  };

  const server = http.createServer((req, res) => {
    req.resume(); // No route takes a body.
    handle(req, res).catch((error: Error) => {
      console.error(`request failed: ${error.message}`);
      if (res.headersSent) res.destroy();
      else fail(res, 500, 'internal', error.message);
    });
  });
  const heartbeat = setInterval(() => { for (const res of streams) res.write(': keep-alive\n\n'); }, 15_000);
  heartbeat.unref();

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      port = (server.address() as { port: number }).port;
      resolve({
        port, token,
        // A fragment is never sent to a server or in a Referer header.
        url: `http://127.0.0.1:${port}/#token=${token}`,
        close: () => new Promise((done) => {
          clearInterval(heartbeat);
          session.off('graph', onGraph);
          session.off('status', onStatus);
          for (const res of streams) res.end();
          server.close(() => done());
          server.closeAllConnections();
        }),
      });
    });
  });
}
