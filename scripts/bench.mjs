// Measures scans of generated projects and the frame rate of a full city. Takes under a minute.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ENGINE, ROOT } from './lib.mjs';

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const ms = (n) => `${Math.round(n)} ms`;

/** `count` small modules in folders of 50, each importing three others. Kept between runs. */
function generate(count) {
  const root = path.join(ROOT, 'fixtures/large-generated', String(count));
  if (fs.existsSync(path.join(root, 'done.txt'))) return root;
  const at = (i) => `group${Math.floor(i / 500)}/part${Math.floor(i / 50) % 10}/module${i}`;
  for (let i = 0; i < count; i++) {
    const file = path.join(root, `${at(i)}.ts`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const imports = [1, 7, 131].map((step) => `import { value as v${step} } from '../../${at((i + step) % count)}';`);
    const body = Array.from({ length: 10 + (i * 37) % 90 }, (_, n) => `export function f${n}(x: number) { return x + v1 * ${n}; }`);
    fs.writeFileSync(file, [...imports, ...body, `export const value = ${i};`, ''].join('\n'));
  }
  fs.writeFileSync(path.join(root, 'done.txt'), 'generated\n');
  return root;
}

async function scanProject(count) {
  const { Session } = await import('../apps/bridge/src/session.ts');
  const { Engine } = await import('../apps/bridge/src/engine.ts');
  const root = generate(count);
  const engine = new Engine(ENGINE);
  const limits = { maxFiles: 20_000, maxFileBytes: 1048576 };
  await engine.scan(root, limits); // Warm the file cache, as the plan's target assumes.
  const inventory = [];
  for (let i = 0; i < 5; i++) { const t = performance.now(); await engine.scan(root, limits); inventory.push(performance.now() - t); }
  const session = new Session({ root, engine, limits, cacheDir: path.join(ROOT, '.bloodverse/cache') });
  const time = async (work) => { const t = performance.now(); await work(); return performance.now() - t; };
  const first = await time(() => session.refresh());
  const target = path.join(root, 'group0/part0/module0.ts');
  const original = fs.readFileSync(target, 'utf8');
  const edits = [];
  try {
    for (let i = 0; i < 3; i++) { fs.writeFileSync(target, `${original}// edit ${i}\n`); edits.push(await time(() => session.refresh())); }
  } finally { fs.writeFileSync(target, original); }
  const impact = await time(() => session.impact('file:group0/part0/module0.ts'));
  const { stats } = session.graph;
  const row = {
    files: stats.files, imports: stats.edges, 'inventory (median of 5)': ms(median(inventory)), 'first full scan': ms(first),
    'rescan after one edit': ms(median(edits)), impact: ms(impact), 'graph JSON': `${(JSON.stringify(session.graph).length / 1e6).toFixed(1)} MB`,
    'bridge memory': `${Math.round(process.memoryUsage().rss / 1e6)} MB`,
  };
  await session.close();
  return row;
}

async function frames() {
  const { chromium } = await import('@playwright/test');
  const app = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'apps/bridge/src/main.ts'), 'open', generate(1000), '--no-watch']);
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      let out = '';
      app.stdout.on('data', (d) => { out += d; const m = /Open (http\S+)/.exec(out); if (m) resolve(m[1]); });
      app.on('exit', () => reject(new Error('the app stopped early')));
    });
    browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await page.goto(url);
    await page.locator('canvas').waitFor();
    await page.waitForTimeout(1500);
    const renderer = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    });
    await page.evaluate(() => { window.times = []; const tick = (t) => { window.times.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await page.mouse.move(700, 450);
    await page.mouse.down();
    for (let i = 0; i < 180; i++) await page.mouse.move(700 + Math.sin(i / 15) * 250, 450 + Math.cos(i / 20) * 60);
    await page.mouse.up();
    const gaps = (await page.evaluate(() => window.times)).map((t, i, all) => t - all[i - 1]).slice(1).sort((a, b) => a - b);
    return { renderer, 'median frame': `${median(gaps).toFixed(1)} ms`, '95th percentile frame': `${gaps[Math.floor(gaps.length * 0.95)].toFixed(1)} ms`, frames: gaps.length };
  } finally { await browser?.close(); app.kill(); }
}

if (process.argv[2] === 'scan') console.log(JSON.stringify(await scanProject(Number(process.argv[3]))));
else {
  console.log(`${os.cpus()[0].model}, ${Math.round(os.totalmem() / 2 ** 30)} GB RAM, ${os.version()} ${os.release()}, Node ${process.version}`);
  // One process per size, one after another, so neither timing nor memory is shared.
  for (const size of [1000, 10_000]) {
    console.table([JSON.parse(execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', import.meta.filename, 'scan', String(size)], { encoding: 'utf8' }))]);
  }
  console.table([await frames()]);
}
