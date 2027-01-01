import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { type RunningServer, startServer } from '../src/server.ts';
import type { Session } from '../src/session.ts';
import { copyFixture, scanned, tempDir, write } from './helpers.ts';

let root: string;
let session: Session;
let server: RunningServer;

const call = (url: string, options: { method?: string; headers?: Record<string, string>; auth?: boolean } = {}) =>
  new Promise<{ status: number; text: string; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
    const headers = { ...(options.auth === false ? {} : { authorization: `Bearer ${server.token}` }), ...options.headers };
    const req = http.request({ host: '127.0.0.1', port: server.port, path: url, method: options.method ?? 'GET', headers }, (res) => {
      let text = '';
      res.on('data', (d) => (text += d)).on('end', () => resolve({ status: res.statusCode!, text, headers: res.headers }));
    });
    req.on('error', reject).end();
  });
const source = (id: string) => call(`/api/source/${encodeURIComponent(id)}`);

beforeAll(async () => {
  root = copyFixture();
  write(root, { '.env': 'TOKEN=LEAKED', 'long.ts': `// ${'é'.repeat(200_000)}\n` });
  ({ session } = await scanned(root));
  const webDir = tempDir('web');
  write(webDir, { 'index.html': '<h1>app</h1>', 'assets/app.js': '1' });
  server = await startServer(session, { webDir });
  return () => server.close();
});

describe('access', () => {
  it('needs the token on every API route', async () => {
    for (const url of ['/api/health', '/api/graph', '/api/export', '/api/events', '/api/source/x', '/api/impact/x', '/api/nope']) {
      expect((await call(url, { auth: false })).status, url).toBe(401);
      expect((await call(url, { headers: { authorization: 'Bearer wrong' } })).status, url).toBe(401);
    }
    expect((await call('/api/rescan', { method: 'POST', auth: false })).status).toBe(401);
  });
  it('refuses other hosts and origins', async () => {
    expect((await call('/api/health', { headers: { host: `evil.example:${server.port}` } })).status).toBe(403);
    expect((await call('/', { headers: { host: 'evil.example' } })).status).toBe(403);
    for (const origin of ['http://evil.example', 'null', 'http://127.0.0.1:1']) {
      expect((await call('/api/health', { headers: { origin } })).status, origin).toBe(403);
    }
    const ok = await call('/api/health', { headers: { origin: `http://127.0.0.1:${server.port}` } });
    expect(ok.status).toBe(200);
    expect(ok.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('listens on loopback only and sends protective headers', async () => {
    expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#token=/);
    const page = await call('/', { auth: false });
    expect(page).toMatchObject({ status: 200, text: '<h1>app</h1>' });
    expect(page.headers['content-security-policy']).toContain("default-src 'none'");
  });
  it('serves only built files', async () => {
    expect((await call('/assets/app.js', { auth: false })).status).toBe(200);
    for (const url of ['/../package.json', '/..%2f..%2fpackage.json', '/assets/../../x', '/C:/Windows/win.ini', '/.env']) {
      expect((await call(url, { auth: false })).status, url).toBe(404);
    }
  });
});

describe('source', () => {
  it('returns indexed text', async () => {
    const body = JSON.parse((await source('file:dir with space/ünïcode.ts')).text);
    expect(body).toMatchObject({ path: 'dir with space/ünïcode.ts', text: "export const unicode = 'ü';\n", truncated: false });
  });
  it('refuses anything that is not an indexed file id', async () => {
    for (const id of ['file:.env', 'file:../mixed-repo/.env', 'file:src/../.env', 'file:/etc/passwd', 'file:C:/Windows/win.ini', `file:${root}/.env`, 'folder:src', 'src/main.ts', '', '%']) {
      const r = await source(id);
      expect(r.status, id).toBe(404);
      expect(r.text).not.toContain('LEAKED');
    }
    expect((await call('/api/source/%E0%A4%A')).status).toBe(404);
  });
  it('caps long files between characters', async () => {
    const body = JSON.parse((await source('file:long.ts')).text);
    expect(body.truncated).toBe(true);
    expect(Buffer.byteLength(body.text)).toBeLessThanOrEqual(256 * 1024);
    expect(body.text).not.toContain('\uFFFD');
  });
  it('does not follow a folder swapped for a junction after the scan', async () => {
    const outside = tempDir('outside');
    write(outside, { 'report.py': 'LEAKED' });
    fs.renameSync(path.join(root, 'tools'), path.join(path.dirname(root), 'moved-tools'));
    fs.symlinkSync(outside, path.join(root, 'tools'), 'junction');
    const r = await source('file:tools/report.py');
    expect(r.text).not.toContain('LEAKED');
    expect(JSON.parse(r.text)).toMatchObject({ text: null, reason: expect.stringContaining('leaves the scanned folder') });
  });
});

describe('events', () => {
  it('keeps sending after the first message', async () => {
    const stop = new AbortController();
    const res = await fetch(`http://127.0.0.1:${server.port}/api/events`, { headers: { authorization: `Bearer ${server.token}` }, signal: stop.signal });
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    expect((await reader.read()).value).toContain('event: status');
    await new Promise((r) => setTimeout(r, 100));
    write(root, { 'src/later.ts': 'export {};\n' });
    await session.refresh();
    let text = '';
    while (!text.includes('event: graph')) {
      const part = await reader.read();
      if (part.done) throw new Error('the stream ended');
      text += part.value;
    }
    expect(text).toContain('src/later.ts');
    stop.abort();
    await reader.cancel().catch(() => {});
  });
});

describe('data routes', () => {
  it('exports metadata without source or absolute paths', async () => {
    const r = await call('/api/export');
    expect(r.headers['content-disposition']).toContain('attachment');
    for (const word of ['LEAKED', 'text.trim', path.basename(path.dirname(root)), 'Users']) expect(r.text, word).not.toContain(word);
  });
  it('answers impact and unknown nodes', async () => {
    const r = JSON.parse((await call(`/api/impact/${encodeURIComponent('file:src/auth.ts')}`)).text);
    expect(r.direct).toBe(3);
    expect((await call('/api/impact/file%3Anope')).status).toBe(404);
  });
});
