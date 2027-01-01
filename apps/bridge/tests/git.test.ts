import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseStatus } from '../src/git.ts';
import { findProgram } from '../src/process.ts';
import { commitAll, git, scanned, tempDir, write } from './helpers.ts';

const statuses = (graph: { nodes: { path: string; gitStatus?: string }[] }) =>
  Object.fromEntries(graph.nodes.filter((n) => n.gitStatus).map((n) => [n.path, n.gitStatus]));

describe('git status', () => {
  it('reports each kind of change, with spaces and Unicode', async () => {
    const root = tempDir();
    write(root, { 'same.ts': 'a', 'edit me.ts': 'a', 'gone.ts': 'a', 'öld.ts': 'a long enough line to be seen as a rename\n' });
    commitAll(root);
    write(root, { 'edit me.ts': 'b', 'new ü.ts': 'n', 'staged.ts': 's' });
    fs.rmSync(path.join(root, 'gone.ts'));
    git(root, 'add', 'staged.ts');
    git(root, 'mv', 'öld.ts', 'renamed.ts');
    const { graph } = await scanned(root);
    expect(statuses(graph)).toEqual({ 'same.ts': 'clean', 'edit me.ts': 'modified', 'new ü.ts': 'untracked', 'staged.ts': 'added', 'renamed.ts': 'renamed' });
    expect(graph.deletedPaths).toEqual(['gone.ts', 'öld.ts']);
  });

  it('uses paths relative to a scanned subfolder', async () => {
    const top = tempDir();
    write(top, { 'outer.ts': 'a', 'sub/in.ts': 'a' });
    commitAll(top);
    write(top, { 'outer.ts': 'b', 'sub/in.ts': 'b' });
    const { graph } = await scanned(path.join(top, 'sub'));
    expect(statuses(graph)).toEqual({ 'in.ts': 'modified' });
  });

  it('parses conflicts and ignores paths outside the prefix', () => {
    const line = 'u UU N... 100644 100644 100644 100644 a b c sub/a b.ts';
    expect(parseStatus(`${line}\0? other/x.ts\0`, 'sub/')).toEqual([{ path: 'a b.ts', status: 'conflicted' }]);
  });
});

describe('a hostile repository', () => {
  it('cannot run its filters, monitor or hooks', async () => {
    const root = tempDir();
    write(root, { 'a.ts': 'one\n', '.gitattributes': '*.ts filter=evil\n' });
    commitAll(root);
    const marker = path.join(path.dirname(root), 'ran');
    const command = `echo ran >> '${marker.replaceAll('\\', '/')}'; cat`;
    for (const key of ['filter.evil.clean', 'filter.evil.smudge', 'core.fsmonitor']) git(root, 'config', key, command);
    write(root, { '.git/hooks/post-index-change': `#!/bin/sh\n${command}\n` });
    write(root, { 'a.ts': 'two\n' });
    // Prove the trap is live first: plain Git does run it.
    git(root, 'status', '--porcelain');
    expect(fs.existsSync(marker)).toBe(true);
    fs.rmSync(marker);
    write(root, { 'a.ts': 'six\n' });
    const { graph } = await scanned(root);
    expect(statuses(graph)['a.ts']).toBe('modified');
    expect(fs.existsSync(marker)).toBe(false);
  });

  it('cannot supply the git program', () => {
    const root = tempDir();
    const name = process.platform === 'win32' ? 'git.exe' : 'git';
    write(root, { [name]: 'fake', [`bin/${name}`]: 'fake' });
    expect(findProgram('git', root, [root, path.join(root, 'bin'), '.', ''].join(path.delimiter))).toBeNull();
    const real = tempDir('tools');
    write(real, { [name]: 'x' });
    expect(findProgram('git', root, [path.join(root, 'bin'), real].join(path.delimiter))).toBe(path.join(real, name));
  });
});
