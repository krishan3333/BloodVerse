import { describe, expect, it } from 'vitest';
import { graph, relativePath } from '../src/index.ts';

// The example of plan section 6, in the final field names.
const example = {
  schemaVersion: 1, revision: 1, project: { name: 'example', engineVersion: '0.1.0', gitState: 'ok' },
  nodes: [
    { id: 'folder:src', kind: 'folder', path: 'src', name: 'src', parentId: null },
    { id: 'file:src/a.ts', kind: 'file', path: 'src/a.ts', name: 'a.ts', parentId: 'folder:src', language: 'typescript', loc: 1, bytes: 2, content: 'text', analysis: 'outline-imports', gitStatus: 'clean' },
  ],
  edges: [], looseImports: [], deletedPaths: [], diagnostics: [], notes: [],
  stats: { files: 1, folders: 1, edges: 0, skipped: 0, skippedBy: { ignored: 0, excluded: 0, denied: 0, links: 0, special: 0, errors: 0 }, externalImports: 0, unresolvedImports: 0, truncated: false },
};

describe('protocol', () => {
  it('accepts the documented shape', () => expect(graph.parse(example)).toEqual(example));
  it('refuses another version, unknown fields and bad enums', () => {
    expect(graph.safeParse({ ...example, schemaVersion: 2 }).success).toBe(false);
    expect(graph.safeParse({ ...example, source: 'text' }).success).toBe(false);
    expect(graph.safeParse({ ...example, nodes: [{ ...example.nodes[1], gitStatus: 'odd' }] }).success).toBe(false);
  });
  it('accepts only contained relative paths', () => {
    for (const ok of ['a', 'a b/ü.ts', '..a/b']) expect(relativePath.safeParse(ok).success, ok).toBe(true);
    for (const bad of ['', '/a', 'a/', '../a', 'a/./b', 'C:/a', 'a\\b']) expect(relativePath.safeParse(bad).success, bad).toBe(false);
  });
});
