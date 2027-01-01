import type { GraphNode } from '@bloodverse/protocol';

export interface Building {
  id: string;
  path: string;
  name: string;
  kind: 'file' | 'cluster';
  x: number;
  z: number;
  width: number;
  height: number;
  /** The file, or nothing for a cluster. */
  node?: GraphNode;
  /** Files a cluster stands for. */
  files: number;
}
export interface District { id: string; path: string; name: string; depth: number; x: number; z: number; width: number; length: number }
export interface City { buildings: Building[]; districts: District[]; width: number; length: number; shownFiles: number; totalFiles: number }

const CELL = 1.3;
const BODY = 1;
const PAD = 0.7;
const MAX_HEIGHT = 10;
const TALLEST_LOC = 5000;

/** Log scale, capped, so one huge file does not flatten the rest. */
export const heightOf = (loc: number | undefined) =>
  loc === undefined ? 0.2 : 0.3 + (MAX_HEIGHT - 0.3) * Math.min(1, Math.log2(1 + loc) / Math.log2(1 + TALLEST_LOC));

interface Folder { path: string; name: string; files: GraphNode[]; folders: Folder[]; total: number }
interface Box { width: number; length: number; place(x: number, z: number): void }

const byPath = (a: { path: string }, b: { path: string }) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

function folderTree(nodes: GraphNode[], focus: string): Folder {
  const make = (path: string, name: string): Folder => ({ path, name, files: [], folders: [], total: 0 });
  const all = new Map<string, Folder>([['', make('', '')]]);
  for (const n of nodes) if (n.kind === 'folder') all.set(n.path, make(n.path, n.name));
  for (const n of nodes) {
    const parent = all.get(n.parentId?.slice('folder:'.length) ?? '');
    if (n.kind === 'file') parent?.files.push(n);
    else parent?.folders.push(all.get(n.path)!);
  }
  const finish = (f: Folder): number => {
    f.files.sort(byPath);
    f.folders.sort(byPath);
    return (f.total = f.folders.reduce((sum, c) => sum + finish(c), f.files.length));
  };
  finish(all.get('')!);
  return all.get(focus) ?? all.get('')!;
}

/**
 * Lays folders out as nested blocks that never overlap. The same graph always gives the same city.
 * Past `budget` buildings, deeper folders collapse into one cluster each.
 */
export function layoutCity(nodes: GraphNode[], options: { focus?: string; budget?: number } = {}): City {
  const budget = options.budget ?? 1000;
  const top = folderTree(nodes, options.focus ?? '');
  const open = new Set<Folder>([top]);
  const topFiles = Math.min(top.files.length, Math.max(1, budget - top.folders.length));
  let used = topFiles + top.folders.length;
  // Breadth first, so every part of the project opens before any part opens deeply.
  for (const queue = [...top.folders]; queue.length > 0;) {
    const f = queue.shift()!;
    const cost = f.files.length + f.folders.length - 1;
    if (used + cost > budget) continue;
    used += cost;
    open.add(f);
    queue.push(...f.folders);
  }

  const buildings: Building[] = [];
  const districts: District[] = [];
  const cluster = (id: string, path: string, name: string, files: number): Box => {
    const width = BODY + Math.min(4, Math.log10(1 + files) * 1.5);
    return {
      width: width + PAD, length: width + PAD,
      place: (x, z) => buildings.push({ id, path, name, kind: 'cluster', files, width, height: 0.8 + Math.log10(1 + files), x: x + (width + PAD) / 2, z: z + (width + PAD) / 2 }),
    };
  };
  const block = (f: Folder, depth: number): Box => {
    const files = f === top ? f.files.slice(0, topFiles) : f.files;
    const boxes: Box[] = [];
    if (files.length > 0) {
      const columns = Math.ceil(Math.sqrt(files.length));
      boxes.push({
        width: columns * CELL, length: Math.ceil(files.length / columns) * CELL,
        place: (x, z) => files.forEach((node, i) => buildings.push({
          id: node.id, path: node.path, name: node.name, kind: 'file', node, files: 1, width: BODY, height: heightOf(node.loc),
          x: x + ((i % columns) + 0.5) * CELL, z: z + (Math.floor(i / columns) + 0.5) * CELL,
        })),
      });
    }
    if (files.length < f.files.length) boxes.push(cluster(`more:${f.path}`, f.path, `${f.files.length - files.length} more files`, f.files.length - files.length));
    const inner = f.folders.map((c) => ({ path: c.path, box: open.has(c) ? block(c, depth + 1) : cluster(`folder:${c.path}`, c.path, c.name, c.total) }));
    inner.sort((a, b) => b.box.length - a.box.length || byPath(a, b));
    boxes.push(...inner.map((i) => i.box));

    // Shelves: fill a row up to the target width, then start the next row behind it.
    const area = boxes.reduce((sum, b) => sum + b.width * b.length, 0);
    const target = Math.max(Math.sqrt(area) * 1.2, ...boxes.map((b) => b.width));
    const placed: { box: Box; x: number; z: number }[] = [];
    let x = 0, z = 0, row = 0, width = 0;
    for (const box of boxes) {
      if (x > 0 && x + box.width > target + 1e-9) { z += row + PAD; x = 0; row = 0; }
      placed.push({ box, x, z });
      x += box.width + PAD;
      width = Math.max(width, x - PAD);
      row = Math.max(row, box.length);
    }
    const size = { width: Math.max(width, CELL) + PAD * 2, length: Math.max(z + row, CELL) + PAD * 2 };
    return {
      ...size,
      place: (ox, oz) => {
        districts.push({ id: `folder:${f.path}`, path: f.path, name: f.name, depth, x: ox + size.width / 2, z: oz + size.length / 2, ...size });
        for (const p of placed) p.box.place(ox + PAD + p.x, oz + PAD + p.z);
      },
    };
  };
  const city = block(top, 0);
  city.place(-city.width / 2, -city.length / 2);
  return { buildings, districts, width: city.width, length: city.length, shownFiles: buildings.filter((b) => b.kind === 'file').length, totalFiles: top.total };
}

/** The building a path is drawn as: its own, or the closest cluster that contains it. */
export function findBuilding(byId: ReadonlyMap<string, Building>, path: string): Building | undefined {
  const own = byId.get(`file:${path}`);
  if (own) return own;
  for (let end = path.lastIndexOf('/'); ; end = path.lastIndexOf('/', end - 1)) {
    const folder = end < 0 ? '' : path.slice(0, end);
    const found = byId.get(`folder:${folder}`) ?? byId.get(`more:${folder}`);
    if (found || end <= 0) return found;
  }
}
