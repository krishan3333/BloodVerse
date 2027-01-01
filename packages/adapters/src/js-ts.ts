import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { setImmediate as yieldToEvents } from 'node:timers/promises';
import type { Diagnostic, FileEntry, FileFacts, ImportFact, SymbolFact } from '@bloodverse/protocol';
import ts from 'typescript';
import { type AnalysisContext, type LanguageAdapter, basic } from './types.ts';

type RawImport = Pick<ImportFact, 'specifier' | 'line' | 'form'> & { literal: boolean };
interface Parsed { symbols: SymbolFact[]; imports: RawImport[]; diagnostics: Diagnostic[] }

// The compiler sees the scan as a virtual folder, so resolution cannot reach the real disk.
const VROOT = '/repo';
const toVirtual = (path: string) => (path === '' ? VROOT : `${VROOT}/${path}`);
const toRelative = (path: string) => (path.startsWith(`${VROOT}/`) ? path.slice(VROOT.length + 1) : null);

const scriptKind = (path: string) => {
  const ext = posix.extname(path).toLowerCase();
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.ts' || ext === '.mts' || ext === '.cts') return ts.ScriptKind.TS;
  return ts.ScriptKind.JSX; // Plain .js files often hold JSX, and JSX parsing accepts all of JavaScript.
};

/** Parses one file. Lines are 1-based; the compiler counts UTF-16 units from 0. */
export function parseModule(path: string, text: string): Parsed {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, scriptKind(path));
  const lineAt = (pos: number) => file.getLineAndCharacterOfPosition(pos).line + 1;
  const symbols: SymbolFact[] = [];
  const imports: RawImport[] = [];

  const addSymbol = (name: string, kind: string, node: ts.Node) =>
    symbols.push({ name, kind, startLine: lineAt(node.getStart(file)), endLine: lineAt(node.getEnd()) });
  const addImport = (form: RawImport['form'], node: ts.Node, specifier: ts.Node | undefined) => {
    const literal = specifier !== undefined && ts.isStringLiteralLike(specifier);
    // A computed specifier is source text, so it is described and not copied.
    imports.push({ form, literal, line: lineAt(node.getStart(file)), specifier: literal ? specifier.text : '<expression>' });
  };

  const outline = (statements: readonly ts.Node[], scope: string) => {
    for (const node of statements) {
      if (ts.isFunctionDeclaration(node)) addSymbol(scope + (node.name?.text ?? 'default'), 'function', node);
      else if (ts.isClassDeclaration(node)) {
        const name = scope + (node.name?.text ?? 'default');
        addSymbol(name, 'class', node);
        for (const member of node.members) {
          if (ts.isConstructorDeclaration(member)) addSymbol(`${name}.constructor`, 'method', member);
          else if (ts.isMethodDeclaration(member) || ts.isGetAccessor(member) || ts.isSetAccessor(member)) {
            addSymbol(`${name}.${member.name.getText(file)}`, 'method', member);
          } else if (ts.isPropertyDeclaration(member) && member.initializer && isFunctionValue(member.initializer)) {
            addSymbol(`${name}.${member.name.getText(file)}`, 'method', member);
          }
        }
      } else if (ts.isInterfaceDeclaration(node)) addSymbol(scope + node.name.text, 'interface', node);
      else if (ts.isTypeAliasDeclaration(node)) addSymbol(scope + node.name.text, 'type', node);
      else if (ts.isEnumDeclaration(node)) addSymbol(scope + node.name.text, 'enum', node);
      else if (ts.isVariableStatement(node)) {
        for (const d of node.declarationList.declarations) {
          if (!ts.isIdentifier(d.name) || !d.initializer) continue;
          if (isFunctionValue(d.initializer)) addSymbol(scope + d.name.text, 'function', d);
          else if (ts.isClassExpression(d.initializer)) addSymbol(scope + d.name.text, 'class', d);
        }
      } else if (ts.isModuleDeclaration(node) && node.body && ts.isModuleBlock(node.body)) {
        outline(node.body.statements, `${scope}${node.name.text}.`);
      }
    }
  };

  // An explicit stack, because generated files can nest deeper than the call stack allows.
  const stack: ts.Node[] = [file];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (ts.isImportDeclaration(node)) addImport('import', node, node.moduleSpecifier);
    else if (ts.isExportDeclaration(node) && node.moduleSpecifier) addImport('reexport', node, node.moduleSpecifier);
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      addImport('require', node, node.moduleReference.expression);
    } else if (ts.isImportTypeNode(node)) {
      addImport('import', node, ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined);
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) addImport('dynamic', node, node.arguments[0]);
      else if (ts.isIdentifier(node.expression) && node.expression.text === 'require' && node.arguments.length === 1) {
        addImport('require', node, node.arguments[0]);
      }
    }
    ts.forEachChild(node, (child) => { stack.push(child); });
  }
  imports.sort((a, b) => a.line - b.line || (a.specifier < b.specifier ? -1 : a.specifier > b.specifier ? 1 : 0));
  outline(file.statements, '');

  // `parseDiagnostics` is set by createSourceFile but is not in the public types.
  const problems = (file as unknown as { parseDiagnostics?: ts.DiagnosticWithLocation[] }).parseDiagnostics ?? [];
  const diagnostics = problems.slice(0, 20).map((d): Diagnostic => ({
    path, line: lineAt(d.start), severity: 'error', source: 'typescript', message: ts.flattenDiagnosticMessageText(d.messageText, ' '),
  }));
  return { symbols, imports, diagnostics };
}

const isFunctionValue = (node: ts.Node) => ts.isArrowFunction(node) || ts.isFunctionExpression(node);

const isConfig = (path: string) => /(^|\/)(tsconfig|jsconfig)[^/]*\.json$/.test(path);
const isPackage = (path: string) => /(^|\/)package\.json$/.test(path);

/** Resolves import text against the scan with the compiler's own rules. */
export class ModuleResolver {
  private context: AnalysisContext;
  private host: ts.ModuleResolutionHost;
  private configs = new Map<string, ts.CompilerOptions[]>();

  constructor(context: AnalysisContext) {
    this.context = context;
    this.host = {
      fileExists: (p) => context.files.has(toRelative(p) ?? ''),
      directoryExists: (p) => p === VROOT || context.folders.has(toRelative(p) ?? ''),
      readFile: (p) => this.read(p),
      realpath: (p) => p,
      getDirectories: () => [],
      useCaseSensitiveFileNames: true,
    };
  }

  private read(virtual: string): string | undefined {
    const path = toRelative(virtual);
    return path !== null && this.context.files.has(path) ? (this.context.readText(path) ?? undefined) : undefined;
  }

  private load(configPath: string): { options: ts.CompilerOptions; references: string[] } | null {
    const text = this.read(toVirtual(configPath));
    if (text === undefined) return null;
    const json = ts.parseConfigFileTextToJson(toVirtual(configPath), text).config ?? {};
    const parsed = ts.parseJsonConfigFileContent(
      json,
      { fileExists: this.host.fileExists, readFile: (p) => this.read(p), readDirectory: () => [], useCaseSensitiveFileNames: true },
      toVirtual(posix.dirname(configPath) === '.' ? '' : posix.dirname(configPath)),
      undefined,
      toVirtual(configPath),
    );
    const references = (parsed.projectReferences ?? [])
      .map((r) => toRelative(r.path)).filter((p): p is string => p !== null)
      .map((p) => (p.endsWith('.json') ? p : `${p}/tsconfig.json`));
    return { options: parsed.options, references };
  }

  /** Options to try for files in `folder`: the nearest config, then the projects it references. */
  private optionsFor(folder: string): ts.CompilerOptions[] {
    const known = this.configs.get(folder);
    if (known) return known;
    const prefix = folder === '' ? '' : `${folder}/`;
    const configPath = ['tsconfig.json', 'jsconfig.json'].map((n) => prefix + n).find((p) => this.context.files.has(p));
    let found: ts.CompilerOptions[];
    if (configPath) {
      const main = this.load(configPath);
      const linked = (main?.references ?? []).map((p) => this.load(p));
      found = [main, ...linked].flatMap((c) => (c ? [c.options] : []));
      if (found.length === 0) found = [{}];
    } else if (folder === '') found = [{}];
    else found = this.optionsFor(posix.dirname(folder) === '.' ? '' : posix.dirname(folder));
    const usable = found.map((o): ts.CompilerOptions => ({
      ...o, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowJs: true, resolveJsonModule: true, jsx: ts.JsxEmit.Preserve,
    }));
    this.configs.set(folder, usable);
    return usable;
  }

  resolve(from: string, specifier: string): Pick<ImportFact, 'outcome' | 'target'> {
    const folder = posix.dirname(from) === '.' ? '' : posix.dirname(from);
    const options = this.optionsFor(folder);
    for (const o of options) {
      const hit = ts.resolveModuleName(specifier, toVirtual(from), o, this.host).resolvedModule;
      const target = hit ? toRelative(hit.resolvedFileName) : null;
      if (target !== null && this.context.files.has(target)) return { outcome: 'resolved', target };
    }
    const relative = /^\.{0,2}\//.test(specifier) || specifier === '.' || specifier === '..';
    if (relative) {
      // Bundlers import styles and images by exact path, which the compiler does not resolve.
      const exact = posix.join(folder, specifier.replace(/[?#].*$/, ''));
      if (specifier.startsWith('.') && this.context.files.has(exact)) return { outcome: 'resolved', target: exact };
      return { outcome: 'unresolved', target: null };
    }
    const aliased = specifier.startsWith('#') || options.some((o) => Object.keys(o.paths ?? {}).some((p) => matchesAlias(p, specifier)));
    return { outcome: aliased ? 'unresolved' : 'external', target: null };
  }
}

function matchesAlias(pattern: string, specifier: string): boolean {
  if (pattern === '*') return false;
  const star = pattern.indexOf('*');
  if (star < 0) return pattern === specifier;
  return specifier.startsWith(pattern.slice(0, star)) && specifier.endsWith(pattern.slice(star + 1));
}

/** Reuses parses while a file's fingerprint holds, and links while the file set and configs hold. */
export class JsTsAdapter implements LanguageAdapter {
  id = 'js-ts';
  languages = ['typescript', 'javascript'];
  capability = `Outline and static imports (TypeScript ${ts.version} parser)`;
  private parsed = new Map<string, { fingerprint: string; value: Parsed }>();
  private facts = new Map<string, { fingerprint: string; value: FileFacts }>();
  private linkKey = '';
  private resolver: ModuleResolver | null = null;
  private configPrints = new Map<string, string>();

  /** Every scanned file's fingerprint, so edits to a config are noticed. */
  setFingerprints(all: FileEntry[]) {
    this.configPrints = new Map(all.filter((f) => isConfig(f.path) || isPackage(f.path)).map((f) => [f.path, f.fingerprint]));
  }

  async analyze(files: FileEntry[], context: AnalysisContext): Promise<FileFacts[]> {
    const hash = createHash('sha256');
    for (const p of [...context.files].sort()) hash.update(p).update('\0').update(this.configPrints.get(p) ?? '').update('\n');
    const key = hash.digest('hex');
    if (key !== this.linkKey || !this.resolver) {
      this.facts.clear();
      this.linkKey = key;
    }
    this.resolver = new ModuleResolver(context);
    const out: FileFacts[] = [];
    let slice = Date.now();
    for (const file of files) {
      if (Date.now() - slice > 25) { // Keep the local server answering during a long analysis.
        await yieldToEvents();
        context.signal?.throwIfAborted();
        slice = Date.now();
      }
      out.push(this.analyzeOne(file, context));
    }
    const live = new Set(files.map((f) => f.path));
    for (const cache of [this.parsed, this.facts]) for (const p of cache.keys()) if (!live.has(p)) cache.delete(p);
    return out;
  }

  private analyzeOne(file: FileEntry, context: AnalysisContext): FileFacts {
    const cached = this.facts.get(file.path);
    if (cached?.fingerprint === file.fingerprint) return cached.value;
    let parsed = this.parsed.get(file.path);
    if (parsed?.fingerprint !== file.fingerprint) {
      const text = context.readText(file.path);
      if (text === null) return basic(file.path, 'The file changed or could not be read during analysis.');
      try {
        parsed = { fingerprint: file.fingerprint, value: parseModule(file.path, text) };
      } catch (error) {
        return basic(file.path, `The TypeScript parser failed on this file: ${(error as Error).message}`);
      }
      this.parsed.set(file.path, parsed);
    }
    const { symbols, imports, diagnostics } = parsed!.value;
    const value: FileFacts = {
      path: file.path, analysis: 'outline-imports', reason: null, symbols, diagnostics,
      imports: imports.map(({ literal, ...i }) => ({
        ...i, ...(literal ? this.resolver!.resolve(file.path, i.specifier) : { outcome: 'nonliteral' as const, target: null }),
      })),
    };
    this.facts.set(file.path, { fingerprint: file.fingerprint, value });
    return value;
  }
}
