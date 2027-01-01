import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { Engine } from './engine.ts';
import { isInside } from './process.ts';
import { startServer } from './server.ts';
import { Session } from './session.ts';

const APP = path.resolve(import.meta.dirname, '../../..');
const USAGE = `BloodVerse - explore a local codebase as a 3D city

  npm run launch -- FOLDER [options]   scan, watch and serve the app on 127.0.0.1
  npm run scan -- FOLDER [options]     print the graph as JSON and exit

Options:
  --port N          port to listen on (default: any free port)
  --open            open the app in the default browser
  --no-watch        do not watch for changes
  --max-files N     files to index (default 10000)
  --trust-blood     run the Blood compiler on this project to outline .blood files`;

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: 'string' }, open: { type: 'boolean' }, 'no-watch': { type: 'boolean' }, 'max-files': { type: 'string' },
      'trust-blood': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, folder, ...rest] = positionals;
  if (values.help || !folder || rest.length > 0 || (command !== 'open' && command !== 'scan')) {
    console.error(USAGE);
    return values.help ? 0 : 2;
  }
  const whole = (name: string, text: string | undefined, max: number) => {
    if (text === undefined) return undefined;
    const n = Number(text);
    if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(`--${name} must be a whole number from 0 to ${max}`);
    return n;
  };
  const port = whole('port', values.port, 65535);
  const maxFiles = whole('max-files', values['max-files'], 200_000);
  // npm changes the working folder to the workspace; INIT_CWD is where the user typed the command.
  const root = path.resolve(process.env.INIT_CWD ?? process.cwd(), folder);
  if (!fs.existsSync(root)) throw new Error(`No such folder: ${root}`);

  let cacheDir = path.join(process.env.LOCALAPPDATA ?? process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), '.cache'), 'bloodverse');
  if (isInside(fs.realpathSync.native(root), cacheDir)) cacheDir = path.join(os.tmpdir(), 'bloodverse');
  const engine = new Engine(process.env.BLOODVERSE_ENGINE ?? path.join(APP, 'bin', process.platform === 'win32' ? 'bloodverse-engine.exe' : 'bloodverse-engine'));
  const session = new Session({ root, engine, cacheDir, trustBlood: values['trust-blood'], limits: maxFiles === undefined ? {} : { maxFiles } });

  if (command === 'scan') {
    await session.refresh();
    const { scan } = session.health();
    if (!session.graph) throw new Error(scan.error ?? 'The scan failed.');
    process.stdout.write(`${JSON.stringify(session.graph, null, 2)}\n`);
    return 0;
  }

  const server = await startServer(session, { port, webDir: path.join(APP, 'apps/web/dist') });
  console.log(`BloodVerse is scanning ${session.root}\nOpen ${server.url}\nPress Ctrl+C to stop.`);
  session.on('graph', ({ revision }) => {
    const { stats } = session.graph!;
    console.log(`Revision ${revision}: ${stats.files} files, ${stats.edges} imports, ${session.health().scan.milliseconds} ms`);
  });
  let reported = '';
  session.on('status', () => {
    const { scan, watcher } = session.health();
    const problem = scan.error ?? watcher.error ?? '';
    if (problem && problem !== reported) console.error(`Problem: ${problem}`);
    reported = problem;
  });
  if (!values['no-watch']) await session.watch().catch((error: Error) => console.error(`Not watching: ${error.message}`));
  void session.refresh();
  if (values.open) openBrowser(server.url);
  await new Promise<void>((resolve) => { for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.once(s, () => resolve()); });
  await Promise.all([server.close(), session.close()]);
  return 0;
}

function openBrowser(url: string) {
  const [exe, args] = process.platform === 'win32'
    ? [path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['/usr/bin/open', [url]] : ['/usr/bin/xdg-open', [url]];
  spawn(exe as string, args as string[], { stdio: 'ignore', detached: true }).on('error', () => console.error('Could not open a browser.')).unref();
}

main().then((code) => { process.exitCode = code; }, (error: Error) => { console.error(`bloodverse: ${error.message}`); process.exitCode = 1; });
