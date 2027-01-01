import type { GraphNode } from '@bloodverse/protocol';
import { describe, expect, it } from 'vitest';
import { type Building, findBuilding, heightOf, layoutCity } from '../src/layout.ts';

function project(files: string[]): GraphNode[] {
  const folders = new Set<string>();
  for (const f of files) for (let i = f.indexOf('/'); i > 0; i = f.indexOf('/', i + 1)) folders.add(f.slice(0, i));
  const parentId = (p: string) => (p.includes('/') ? `folder:${p.slice(0, p.lastIndexOf('/'))}` : null);
  const base = (p: string) => ({ path: p, name: p.split('/').at(-1)!, parentId: parentId(p) });
  return [
    ...[...folders].map((p): GraphNode => ({ id: `folder:${p}`, kind: 'folder', ...base(p) })),
    ...files.map((p, i): GraphNode => ({ id: `file:${p}`, kind: 'file', ...base(p), loc: i })),
  ];
}
const many = (n: number) => Array.from({ length: n }, (_, i) => `d${i % 7}/e${i % 13}/f${i}.ts`).concat(['root.ts', 'a/b.ts']);
const index = (b: Building[]) => new Map(b.map((x) => [x.id, x]));

describe('city layout', () => {
  it('draws every file once, without overlaps, inside its folder', () => {
    const files = many(400);
    const city = layoutCity(project(files));
    expect(city.buildings.map((b) => b.path).sort()).toEqual([...files].sort());
    const hit = (a: Building, b: Building) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.z - b.z) < (a.width + b.width) / 2;
    expect(city.buildings.some((a, i) => city.buildings.slice(i + 1).some((b) => hit(a, b)))).toBe(false);
    for (const b of city.buildings) {
      const home = city.districts.find((d) => d.path === (b.path.includes('/') ? b.path.slice(0, b.path.lastIndexOf('/')) : ''))!;
      expect(Math.abs(b.x - home.x) + b.width / 2).toBeLessThanOrEqual(home.width / 2);
      expect(Math.abs(b.z - home.z) + b.width / 2).toBeLessThanOrEqual(home.length / 2);
    }
    for (const a of city.districts) for (const b of city.districts) {
      if (a === b || a.depth !== b.depth) continue;
      expect(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 - 1e-6 || Math.abs(a.z - b.z) >= (a.length + b.length) / 2 - 1e-6).toBe(true);
    }
  });
  it('does not depend on input order', () => {
    const nodes = project(many(200));
    expect(layoutCity([...nodes].reverse())).toEqual(layoutCity(nodes));
  });
  it('stays inside the budget and still accounts for every file', () => {
    for (const budget of [5, 60, 300]) {
      const city = layoutCity(project(many(2000)), { budget });
      expect(city.buildings.length).toBeLessThanOrEqual(budget + 9);
      expect(city.buildings.reduce((n, b) => n + b.files, 0)).toBe(2002);
      expect(city.shownFiles).toBeLessThan(2002);
    }
    const flat = layoutCity(project(Array.from({ length: 5000 }, (_, i) => `f${i}.ts`)));
    expect(flat.buildings).toHaveLength(1001);
    expect(flat.buildings.at(-1)).toMatchObject({ kind: 'cluster', files: 4000 });
  });
  it('opens a folder, and maps hidden files to their cluster', () => {
    const nodes = project(many(2000));
    const closed = index(layoutCity(nodes, { budget: 20 }).buildings);
    expect(findBuilding(closed, 'd1/e1/f1.ts')?.kind).toBe('cluster');
    const inside = layoutCity(nodes, { budget: 20, focus: 'a' });
    expect(inside.buildings.map((b) => b.path)).toEqual(['a/b.ts']);
    expect(findBuilding(index(inside.buildings), 'root.ts')).toBeUndefined();
  });
  it('scales height with lines, up to a cap', () => {
    expect(heightOf(10)).toBeLessThan(heightOf(100));
    expect(heightOf(5000)).toBe(heightOf(900_000));
    expect(heightOf(undefined)).toBeLessThan(heightOf(0));
  });
  it('handles an empty project', () => expect(layoutCity([]).buildings).toEqual([]));
});
