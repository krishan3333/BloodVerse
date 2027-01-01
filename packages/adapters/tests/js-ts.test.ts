import { describe, expect, it } from 'vitest';
import type { FileEntry } from '@bloodverse/protocol';
import { BloodAdapter, parseOutline } from '../src/blood.ts';
import { JsTsAdapter, ModuleResolver, parseModule } from '../src/js-ts.ts';

function context(files: Record<string, string>) {
  const folders = new Set<string>();
  for (const f of Object.keys(files)) for (let i = f.indexOf('/'); i > 0; i = f.indexOf('/', i + 1)) folders.add(f.slice(0, i));
  const reads: string[] = [];
  return { files: new Set(Object.keys(files)), folders, reads, readText: (p: string) => { reads.push(p); return files[p] ?? null; } };
}
const entry = (path: string, fingerprint = '1'): FileEntry => ({ path, name: path, parent: '', language: 'typescript', bytes: 1, loc: 1, content: 'text', fingerprint });

describe('parsing', () => {
  it('outlines functions, classes and methods with 1-based ranges', () => {
    const { symbols } = parseModule('a.tsx', `// ü 😀
export default function () {}
const arrow = () => {
  return <b/>;
};
class A {
  #x = () => 1;
  get v() { return 1; }
  run() {}
}
namespace N { export function inner() {} }
interface I {} type T = 1; enum E {}
`);
    expect(symbols.map((s) => `${s.kind} ${s.name} ${s.startLine}-${s.endLine}`)).toEqual([
      'function default 2-2', 'function arrow 3-5', 'class A 6-10', 'method A.#x 7-7', 'method A.v 8-8', 'method A.run 9-9',
      'function N.inner 11-11', 'interface I 12-12', 'type T 12-12', 'enum E 12-12',
    ]);
  });
  it('finds every static import form and marks computed ones', () => {
    const { imports } = parseModule('a.ts', "import a from 'a';\nexport * from 'b';\nimport c = require('c');\nfunction f() { return import('d'); }\nrequire('e');\nrequire(name);\ntype T = import('g').X;\n// import 'no';\nconst s = \"import 'no2'\";\nobj.require('no3');\n");
    expect(imports.map((i) => `${i.line} ${i.form} ${i.specifier}`)).toEqual(['1 import a', '2 reexport b', '3 require c', '4 dynamic d', '5 require e', '6 require <expression>', '7 import g']);
  });
  it('keeps what it can from broken code', () => {
    const r = parseModule('a.ts', "import './x';\nfunction ok() {}\nconst = ;\n");
    expect(r.imports).toHaveLength(1);
    expect(r.symbols[0]!.name).toBe('ok');
    expect(r.diagnostics[0]).toMatchObject({ line: 3, severity: 'error' });
  });
  it('survives very deep nesting', () => {
    const r = parseModule('a.js', `x = ${'['.repeat(300)}1${']'.repeat(300)};\nrequire('z');`);
    expect(r.imports).toHaveLength(1);
  });
});

describe('resolution', () => {
  const at = (files: Record<string, string>, from: string, spec: string) => {
    const r = new ModuleResolver(context(files)).resolve(from, spec);
    return r.target ?? r.outcome;
  };
  it('handles relative, index, extension and asset paths', () => {
    const files = { 'src/a.ts': '', 'src/b.tsx': '', 'src/lib/index.ts': '', 'src/d.json': '{}', 'src/i.svg': '', 'top.ts': '' };
    expect(['./b', './b.js', './lib', './d.json', './i.svg?url', '../top', './none', '../../escape'].map((s) => at(files, 'src/a.ts', s)))
      .toEqual(['src/b.tsx', 'src/b.tsx', 'src/lib/index.ts', 'src/d.json', 'src/i.svg', 'top.ts', 'unresolved', 'unresolved']);
  });
  it('uses the nearest config, extends, and referenced projects', () => {
    const files = {
      'tsconfig.json': '{"files":[],"references":[{"path":"./tsconfig.app.json"}]}', 'tsconfig.app.json': '{"extends":"./base.json"}',
      'base.json': '{"compilerOptions":{"paths":{"@/*":["./src/*"],"*":["./types/*"]}}}', 'src/a.ts': '', 'src/u.ts': '',
      'pkg/tsconfig.json': '{"compilerOptions":{"paths":{"~/*":["./lib/*"]}}}', 'pkg/lib/z.ts': '', 'pkg/m.ts': '',
    };
    expect(at(files, 'src/a.ts', '@/u')).toBe('src/u.ts');
    expect(at(files, 'src/a.ts', '@/gone')).toBe('unresolved');
    expect(at(files, 'src/a.ts', 'react')).toBe('external');
    expect(at(files, 'src/a.ts', 'node:fs')).toBe('external');
    expect(at(files, 'pkg/m.ts', '~/z')).toBe('pkg/lib/z.ts');
    expect(at(files, 'pkg/m.ts', '@/u')).toBe('external');
  });
  it('survives a broken config and never reads outside the scan', () => {
    const ctx = context({ 'tsconfig.json': '{"extends":"../../../etc/x.json","compilerOptions":{"paths":{"@/*":["../../*"]}}', 'a.ts': '', 'b.ts': '' });
    const r = new ModuleResolver(ctx);
    expect(r.resolve('a.ts', './b').target).toBe('b.ts');
    expect(r.resolve('a.ts', '@/etc/passwd').outcome).toBe('unresolved');
    expect(ctx.reads.every((p) => ctx.files.has(p))).toBe(true);
  });
});

describe('caching', () => {
  it('rereads only changed files and relinks when the file set changes', async () => {
    const files: Record<string, string> = { 'a.ts': "import './b';", 'c.ts': '' };
    const adapter = new JsTsAdapter();
    const go = async (prints: Record<string, string>) => {
      const ctx = context(files);
      const facts = await adapter.analyze(Object.keys(files).map((p) => entry(p, prints[p])), ctx);
      return { reads: ctx.reads, a: facts.find((f) => f.path === 'a.ts')!.imports[0]!.outcome };
    };
    expect(await go({})).toEqual({ reads: ['a.ts', 'c.ts'], a: 'unresolved' });
    expect(await go({ 'c.ts': '2' })).toEqual({ reads: ['c.ts'], a: 'unresolved' });
    files['b.ts'] = '';
    expect(await go({ 'c.ts': '2' })).toEqual({ reads: ['b.ts'], a: 'resolved' });
  });
});

describe('blood adapter', () => {
  it('stays basic without trust, on failure, and outside a package', async () => {
    const ctx = context({ 'p/package.blood': '', 'p/a.blood': '', 'loose.blood': '' });
    const list = ['p/a.blood', 'loose.blood'].map((p) => entry(p));
    expect((await new BloodAdapter(null).analyze(list, ctx)).map((f) => f.analysis)).toEqual(['basic', 'basic']);
    const failing = await new BloodAdapter(async () => { throw new Error('exit 1'); }).analyze(list, ctx);
    expect(failing.map((f) => f.reason).join()).toMatch(/No package.blood.*blood map failed: exit 1/);
  });
  it('refuses output it does not recognise', () => {
    expect(() => parseOutline('{"a":1}')).toThrow('unexpected output');
    expect(parseOutline('[{"name":"x.y","kind":"fn","file":"a\\\\b.blood","sig":"s"}]').get('a/b.blood')).toHaveLength(1);
  });
});
