import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine.ts';
import { runProcess } from '../src/process.ts';
import { ENGINE_EXE, open, tempDir, write } from './helpers.ts';

const node = process.execPath;
const fake = (script: string, timeout = 5000) => {
  const dir = tempDir('fake');
  write(dir, { 'engine.mjs': script });
  return new Engine(node, timeout, [path.join(dir, 'engine.mjs')]);
};

describe('engine failures are errors, never invented data', () => {
  const cases: [string, Engine, RegExp][] = [
    ['missing', new Engine(path.join(path.dirname(ENGINE_EXE), 'no-such-engine.exe')), /engine is missing/],
    ['nonzero exit', fake("console.error('boom'); process.exit(3)"), /exited with 3: boom/],
    ['malformed JSON', fake("console.log('{oops')"), /malformed JSON/],
    ['wrong shape', fake("console.log('{\"schemaVersion\":2}')"), /broke the protocol/],
    ['hang', fake('setInterval(() => {}, 1000)', 300), /took longer than 300 ms/],
  ];
  it.each(cases)('%s', async (_name, engine, message) => {
    const session = open(tempDir(), { engine });
    await session.refresh();
    expect(session.graph).toBeNull();
    expect(session.health().scan).toMatchObject({ state: 'error', error: expect.stringMatching(message) });
  });

  it('refuses bad input with its documented exit status', async () => {
    await expect(runProcess(ENGINE_EXE, ['graph'], { input: '{nope' })).rejects.toMatchObject({ kind: 'exit', exitCode: 4 });
    await expect(runProcess(ENGINE_EXE, ['bogus'])).rejects.toMatchObject({ kind: 'exit', exitCode: 2 });
    await expect(runProcess(ENGINE_EXE, ['scan', path.join(tempDir(), 'none')])).rejects.toMatchObject({ kind: 'exit', exitCode: 3 });
  });
});

describe('processes', () => {
  it('stops at the output cap', async () => {
    const loud = ['-e', "const b='x'.repeat(65536);(function f(){while(process.stdout.write(b));process.stdout.once('drain',f)})()"];
    await expect(runProcess(node, loud, { maxOutputBytes: 1_000_000 })).rejects.toMatchObject({ kind: 'output-limit' });
  });
  it('can be cancelled', async () => {
    const stop = new AbortController();
    const run = runProcess(node, ['-e', 'setInterval(() => {}, 1000)'], { signal: stop.signal });
    setTimeout(() => stop.abort(), 100);
    await expect(run).rejects.toMatchObject({ kind: 'cancelled' });
  });
  it('passes arguments without a shell', async () => {
    const odd = 'a "b" & echo %PATH% $HOME ; ü';
    expect((await runProcess(node, ['-p', 'process.argv[1]', odd])).toString().trim()).toBe(odd);
  });
  it('wants an absolute program path', async () => {
    await expect(runProcess('git', [])).rejects.toMatchObject({ kind: 'missing' });
  });
});
