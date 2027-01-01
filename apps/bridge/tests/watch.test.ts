import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChangeSet } from '@bloodverse/protocol';
import { Watcher } from '../src/watcher.ts';
import { commitAll, copyFixture, git, scanned, write } from './helpers.ts';

describe('live changes', () => {
  it('follows edits, additions, renames, deletions and commits', async () => {
    const root = copyFixture();
    commitAll(root);
    const { session } = await scanned(root);
    await session.watch();
    const next = async (act: () => void): Promise<{ revision: number; changes: ChangeSet; ms: number }> => {
      const started = Date.now();
      const event = new Promise<{ revision: number; changes: ChangeSet }>((resolve) => session.once('graph', resolve));
      act();
      return { ...(await event), ms: Date.now() - started };
    };
    const paths = () => session.graph!.nodes.map((n) => n.path);
    const status = (p: string) => session.graph!.nodes.find((n) => n.path === p)?.gitStatus;

    const edit = await next(() => write(root, { 'src/util/format.ts': "import '../auth';\nexport const format = (t: string) => t;\n" }));
    expect(edit.changes).toEqual({ added: [], changed: ['src/util/format.ts'], removed: [] });
    expect(edit.ms).toBeLessThan(2000);
    expect(session.graph!.edges.some((e) => e.from === 'file:src/util/format.ts' && e.to === 'file:src/auth.ts')).toBe(true);
    expect(status('src/util/format.ts')).toBe('modified');

    const add = await next(() => write(root, { 'src/missing.ts': 'export const gone = 1;\n' }));
    expect(add.changes.added).toEqual(['src/missing.ts']);
    // main.ts did not change, but its import of ./missing now resolves.
    expect(session.graph!.edges.some((e) => e.from === 'file:src/main.ts' && e.to === 'file:src/missing.ts')).toBe(true);

    const rename = await next(() => fs.renameSync(path.join(root, 'src/missing.ts'), path.join(root, 'src/found.ts')));
    expect(rename.changes).toEqual({ added: ['src/found.ts'], changed: [], removed: ['src/missing.ts'] });

    const remove = await next(() => fs.rmSync(path.join(root, 'src/auth.ts')));
    expect(remove.changes.removed).toEqual(['src/auth.ts']);
    expect(paths()).not.toContain('src/auth.ts');
    expect(session.graph!.edges.some((e) => e.from.includes('auth') || e.to.includes('auth'))).toBe(false);
    expect(session.graph!.deletedPaths).toEqual(['src/auth.ts']);

    const alias = await next(() => write(root, { 'tsconfig.json': '{}' }));
    expect(alias.changes.changed).toEqual(['tsconfig.json']);
    expect(session.graph!.edges.some((e) => e.evidence.specifier === '@/util/format')).toBe(false);

    await next(() => { git(root, 'add', '-A'); git(root, 'commit', '-qm', 'next'); });
    await session.refresh();
    expect(status('src/util/format.ts')).toBe('clean');
    expect(session.graph!.revision).toBeGreaterThanOrEqual(7);
  });

  it('ignores excluded folders and Git internals', () => {
    const w = new Watcher(['node_modules', '.git', 'dist'], () => {});
    expect(['src\\a.ts', '.git\\index', '.git/HEAD', null].map((n) => w.matters(n))).toEqual([true, true, true, true]);
    expect(['node_modules\\x\\y.js', 'a/Dist/b.js', '.git\\objects\\ab', '.git\\index.lock'].map((n) => w.matters(n))).toEqual([false, false, false, false]);
  });
});
