import { z } from 'zod';

// Protocol version 1. engine/src/protocol.blood holds the matching Blood types.
export const SCHEMA_VERSION = 1;

const count = z.number().int().nonnegative();
const line = z.number().int().positive();

/** A root-relative path with forward slashes that cannot leave the root. */
export const relativePath = z.string().min(1).refine(
  (p) => !/[\\:\0]/.test(p) && p.split('/').every((part) => part !== '' && part !== '.' && part !== '..'),
  'not a safe relative path',
);
const nodeId = z.string().regex(/^(file|folder):./s);

export const fileEntry = z.strictObject({
  path: relativePath, name: z.string(), parent: z.string(), language: z.string(), bytes: count,
  loc: count.nullable(), content: z.enum(['text', 'binary', 'large', 'unreadable']), fingerprint: z.string(),
});
export const skipCounts = z.strictObject({ ignored: count, excluded: count, denied: count, links: count, special: count, errors: count });
export const scanNote = z.strictObject({ path: z.string(), reason: z.string() });
export const inventory = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION), engineVersion: z.string(), files: z.array(fileEntry), folders: z.array(relativePath),
  skipped: skipCounts, notes: z.array(scanNote), truncated: z.boolean(),
});

export const symbolFact = z.strictObject({ name: z.string(), kind: z.string(), startLine: line.nullable(), endLine: line.nullable() });
export const importForm = z.enum(['import', 'reexport', 'dynamic', 'require']);
export const importFact = z.strictObject({
  specifier: z.string(), line, form: importForm,
  outcome: z.enum(['resolved', 'external', 'unresolved', 'nonliteral']), target: relativePath.nullable(),
});
export const diagnostic = z.strictObject({
  path: z.string(), line: line.nullable(), severity: z.enum(['error', 'warning']), source: z.string(), message: z.string(),
});
export const analysisLevel = z.enum(['outline-imports', 'outline', 'basic']);
export const fileFacts = z.strictObject({
  path: relativePath, analysis: analysisLevel, reason: z.string().nullable(),
  symbols: z.array(symbolFact), imports: z.array(importFact), diagnostics: z.array(diagnostic),
});

export const gitStatus = z.enum(['clean', 'modified', 'added', 'untracked', 'renamed', 'conflicted', 'deleted']);
export const gitState = z.enum(['ok', 'none', 'unavailable']);

export const graphNode = z.strictObject({
  id: nodeId, kind: z.enum(['file', 'folder']), path: relativePath, name: z.string(), parentId: nodeId.nullable(),
  language: z.string().optional(), loc: count.optional(), bytes: count.optional(),
  content: fileEntry.shape.content.optional(), analysis: analysisLevel.optional(), analysisReason: z.string().optional(),
  gitStatus: gitStatus.optional(), symbols: z.array(symbolFact).optional(),
});
export const graphEdge = z.strictObject({
  id: z.string(), from: nodeId, to: nodeId, kind: z.literal('imports'),
  evidence: z.strictObject({ line, specifier: z.string(), form: importForm }), confidence: z.literal('resolved-static'),
});
export const looseImport = z.strictObject({
  from: nodeId, specifier: z.string(), line, form: importForm, outcome: z.enum(['external', 'unresolved', 'nonliteral']),
});
export const graph = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION), revision: count,
  project: z.strictObject({ name: z.string(), engineVersion: z.string(), gitState }),
  nodes: z.array(graphNode), edges: z.array(graphEdge), looseImports: z.array(looseImport), deletedPaths: z.array(relativePath),
  diagnostics: z.array(diagnostic), notes: z.array(scanNote),
  stats: z.strictObject({
    files: count, folders: count, edges: count, skipped: count, skippedBy: skipCounts,
    externalImports: count, unresolvedImports: count, truncated: z.boolean(),
  }),
});

export const impact = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION), revision: count, nodeId, direct: count, transitive: count,
  items: z.array(z.strictObject({ id: nodeId, depth: z.number().int().positive(), via: nodeId })),
});
export const policyInfo = z.strictObject({ schemaVersion: z.literal(SCHEMA_VERSION), engineVersion: z.string(), excludedFolders: z.array(z.string()) });

export const changeSet = z.strictObject({ added: z.array(z.string()), changed: z.array(z.string()), removed: z.array(z.string()) });
export const health = z.strictObject({
  bridgeVersion: z.string(), engineVersion: z.string().nullable(), project: z.string(), revision: count,
  scan: z.strictObject({ state: z.enum(['scanning', 'ready', 'error']), error: z.string().nullable(), milliseconds: count.nullable() }),
  watcher: z.strictObject({ state: z.enum(['watching', 'off', 'failed']), error: z.string().nullable() }),
  git: z.strictObject({ state: gitState, reason: z.string().nullable() }),
  adapters: z.array(z.strictObject({ id: z.string(), languages: z.array(z.string()), capability: z.string() })),
  lastChange: changeSet,
});
export const sourcePreview = z.strictObject({
  nodeId, path: relativePath, revision: count, text: z.string().nullable(), reason: z.string().nullable(),
  truncated: z.boolean(), totalBytes: count,
});

export type FileEntry = z.infer<typeof fileEntry>;
export type Inventory = z.infer<typeof inventory>;
export type SymbolFact = z.infer<typeof symbolFact>;
export type ImportFact = z.infer<typeof importFact>;
export type Diagnostic = z.infer<typeof diagnostic>;
export type FileFacts = z.infer<typeof fileFacts>;
export type GitStatus = z.infer<typeof gitStatus>;
export type GitState = z.infer<typeof gitState>;
export type GraphNode = z.infer<typeof graphNode>;
export type GraphEdge = z.infer<typeof graphEdge>;
export type LooseImport = z.infer<typeof looseImport>;
export type Graph = z.infer<typeof graph>;
export type Impact = z.infer<typeof impact>;
export type ChangeSet = z.infer<typeof changeSet>;
export type Health = z.infer<typeof health>;
export type SourcePreview = z.infer<typeof sourcePreview>;
