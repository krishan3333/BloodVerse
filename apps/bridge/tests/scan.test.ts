import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { commitAll, copyFixture, git, open, scanned, snapshot, tempDir, write } from './helpers.ts';

const byId = (edges: { from: string; to: string; evidence: { form: string } }[]) =>
  edges.map((e) => `${e.from.slice(5)} ${e.evidence.form} ${e.to.slice(5)}`).sort();

describe('mixed fixture', () => {
  it('matches the files and imports that are really there', async () => {
    const root = copyFixture();
    const { graph } = await scanned(root);
    const real = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
      .map((e) => path.relative(root, path.join(e.parentPath, e.name)).replaceAll('\\', '/')).sort();
    expect(graph.nodes.filter((n) => n.kind === 'file').map((n) => n.path).sort()).toEqual(real);
    expect(byId(graph.edges)).toEqual([
      'src/auth.ts import src/session.ts', 'src/index.ts reexport src/auth.ts', 'src/index.ts reexport src/util/format.ts',
      'src/legacy.js require src/util/format.ts', 'src/main.ts dynamic src/util/format.ts', 'src/main.ts import src/auth.ts',
      'src/main.ts import src/styles.css', 'src/main.ts import src/util/format.ts', 'src/session.ts import src/auth.ts',
    ]);
    expect(graph.looseImports.map((i) => [i.specifier, i.outcome, i.line])).toEqual([
      ['react', 'external', 3], ['./missing', 'unresolved', 4], ['@/nowhere', 'unresolved', 5], ['<expression>', 'nonliteral', 17],
    ]);
    const node = (p: string) => graph.nodes.find((n) => n.path === p)!;
    expect(node('src/main.ts')).toMatchObject({ language: 'typescript', loc: 20, analysis: 'outline-imports', parentId: 'folder:src' });
    expect(node('src/main.ts').bytes).toBe(fs.statSync(path.join(root, 'src/main.ts')).size);
    expect(node('tools/report.py')).toMatchObject({ language: 'python', analysis: 'basic', analysisReason: 'No analyzer for python yet.' });
    expect(node('native/hello.blood')).toMatchObject({ language: 'blood', analysis: 'basic' });
    expect(node('docs/notes.xyz')).toMatchObject({ language: 'unknown', analysis: 'basic' });
    expect(node('dir with space/ünïcode.ts').analysis).toBe('outline-imports');
    expect(graph.diagnostics.length).toBeGreaterThan(0);
    expect(new Set(graph.diagnostics.map((d) => d.path))).toEqual(new Set(['src/broken.ts']));
    expect(graph.project.gitState).toBe('none');
  });

  it('gives the same graph twice, writes nothing, and keeps the revision when nothing changed', async () => {
    const root = copyFixture();
    commitAll(root);
    write(root, { 'src/auth.ts': 'export const login = 1;\n' });
    const before = snapshot(root);
    const one = await scanned(root);
    const two = await scanned(root);
    await one.session.refresh();
    expect(JSON.stringify(two.graph)).toBe(JSON.stringify(one.graph));
    expect(one.session.graph!.revision).toBe(1);
    expect(snapshot(root)).toBe(before);
  });

  it('walks a cycle once for impact', async () => {
    const { session } = await scanned(copyFixture());
    const r = await session.impact('file:src/session.ts')!;
    expect(r.items.map((i) => [i.id.slice(5), i.depth])).toEqual([['src/auth.ts', 1], ['src/index.ts', 2], ['src/main.ts', 2]]);
    expect(session.impact('file:nope.ts')).toBeNull();
    expect(session.impact('folder:src')).toBeNull();
  });

  it('outlines trusted Blood packages with the real compiler', async () => {
    const root = copyFixture();
    const before = snapshot(root);
    const { graph } = await scanned(root, { trustBlood: true });
    const node = graph.nodes.find((n) => n.path === 'native/hello.blood')!;
    expect(node.analysis).toBe('outline');
    expect(node.symbols!.map((s) => s.name)).toEqual(expect.arrayContaining(['hello.greeting', 'hello.main']));
    expect(snapshot(root)).toBe(before);
  });
});

describe('what must not be shown', () => {
  it('never names secrets, ignored files or anything behind a junction', async () => {
    const root = copyFixture();
    const outside = tempDir('outside');
    write(outside, { 'private.ts': 'export const OUTSIDE = 1;\n' });
    write(root, {
      '.gitignore': 'logs/\n*.tmp.ts\n!keep.tmp.ts\n', 'logs/a.ts': 'x', 'drop.tmp.ts': 'x', 'keep.tmp.ts': 'x', 'src/.gitignore': '/gen\n', 'src/gen/g.ts': 'x',
      '.env': 'TOKEN=LEAKED', 'src/.env.local': 'TOKEN=LEAKED', 'certs/server.pem': 'LEAKED', 'id_rsa': 'LEAKED', '.ssh/config': 'LEAKED',
      'node_modules/p/index.js': 'x', 'dist/out.js': 'x', 'blob.bin': Buffer.from([1, 0, 2]), 'big.ts': 'x'.repeat(1024 * 1024 + 1),
      'src/uses-secret.ts': "import '../.env';\nimport '../node_modules/p/index.js';\n",
    });
    fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
    commitAll(root);
    git(root, 'rm', '-qf', '--cached', '.env');
    fs.rmSync(path.join(root, 'id_rsa'));
    const { graph } = await scanned(root);
    const text = JSON.stringify(graph.nodes) + JSON.stringify(graph.edges) + JSON.stringify(graph.deletedPaths) + JSON.stringify(graph.notes);
    for (const word of ['LEAKED', '.env', 'server.pem', 'id_rsa', '.ssh', 'private.ts', 'linked', 'logs', 'drop.tmp', 'gen/', 'node_modules', 'dist', path.basename(path.dirname(root))]) {
      expect(text, word).not.toContain(word);
    }
    expect(text).toContain('keep.tmp.ts');
    expect(graph.stats.skippedBy).toMatchObject({ denied: 4, links: 1, excluded: 3, ignored: 3 });
    expect(graph.nodes.find((n) => n.path === 'blob.bin')).toMatchObject({ content: 'binary' });
    expect(graph.nodes.find((n) => n.path === 'big.ts')).toMatchObject({ content: 'large', analysis: 'basic' });
  });

  it('agrees with Git about which files are ignored', async () => {
    const root = tempDir();
    const names = ['a.log', 'keep.log', 'x/a.log', 'x/y/b.txt', 'x/y/c.md', 'docs/a.txt', 'docs/sub/a.txt', 'foo bar.txt', '#hash', 'tmp/z', 'q/tmp/z', 'deep/one/two/f.js', 'deep/f.js', 'A.LOG', '[x].ts', 'x.ts'];
    write(root, {
      ...Object.fromEntries(names.map((n) => [n, 'x'])),
      '.gitignore': '# comment\n*.log\n!keep.log\n/tmp/\ndocs/*.txt\ndeep/**/f.js\nfoo\\ bar.txt\n\\#hash\n\\[x\\].ts\n',
      'x/.gitignore': '!a.log\ny/*\n!y/c.md\n',
    });
    git(root, 'init', '-q');
    const expected = git(root, 'ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean).sort();
    const { graph } = await scanned(root);
    expect(graph.nodes.filter((n) => n.kind === 'file').map((n) => n.path).sort()).toEqual(expected);
  });
});

describe('unusual projects', () => {
  it('handles an empty folder', async () => {
    const { graph } = await scanned(tempDir());
    expect(graph).toMatchObject({ nodes: [], edges: [], stats: { files: 0 } });
  });

  it('says when it stopped at the file limit', async () => {
    const { graph } = await scanned(copyFixture(), { limits: { maxFiles: 3 } });
    expect(graph.stats).toMatchObject({ files: 3, truncated: true });
  });

  it('refuses a root that is a file', () => {
    const root = tempDir();
    write(root, { f: 'x' });
    expect(() => open(path.join(root, 'f'))).toThrow('Not a folder');
  });
});
