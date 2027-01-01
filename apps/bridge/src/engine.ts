import { type Graph, type Impact, type Inventory, graph, impact, inventory, policyInfo } from '@bloodverse/protocol';
import type { z } from 'zod';
import { ProcessError, runProcess } from './process.ts';

/** The native engine's answer could not be used. Nothing is ever substituted for it. */
export class EngineError extends Error {}

export interface Limits { maxFiles: number; maxFileBytes: number }

/** Calls the native Blood engine and validates everything it returns. */
export class Engine {
  exe: string;
  timeoutMs: number;
  private leading: string[];
  /**
   * The long default is for the first scan of a fresh clone, when Windows Defender checks every file.
   * Closing the session still cancels at once. `leading` arguments let a test run a stand-in script in place of the engine.
   */
  constructor(exe: string, timeoutMs = 600_000, leading: string[] = []) {
    this.exe = exe;
    this.timeoutMs = timeoutMs;
    this.leading = leading;
  }

  private async call<S extends z.ZodType>(schema: S, args: string[], input: unknown, signal?: AbortSignal): Promise<z.infer<S>> {
    let stdout: Buffer;
    try {
      stdout = await runProcess(this.exe, [...this.leading, ...args], {
        input: input === undefined ? '' : JSON.stringify(input), signal, timeoutMs: this.timeoutMs,
      });
    } catch (error) {
      if (error instanceof ProcessError && error.kind === 'missing') {
        throw new EngineError(`The Blood engine is missing at ${this.exe}. Run: npm run build:engine`);
      }
      throw error;
    }
    let value: unknown;
    try { value = JSON.parse(stdout.toString('utf8')); } catch { throw new EngineError(`The engine returned malformed JSON for "${args[0]}".`); }
    const checked = schema.safeParse(value);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      throw new EngineError(`The engine broke the protocol for "${args[0]}" at ${issue?.path.join('.')}: ${issue?.message}`);
    }
    return checked.data;
  }

  policy = (signal?: AbortSignal) => this.call(policyInfo, ['policy'], undefined, signal);

  scan(root: string, limits: Limits, signal?: AbortSignal): Promise<Inventory> {
    const args = ['scan', root, '--max-files', String(limits.maxFiles), '--max-file-bytes', String(limits.maxFileBytes)];
    return this.call(inventory, args, undefined, signal);
  }

  graph = (request: unknown, signal?: AbortSignal): Promise<Graph> => this.call(graph, ['graph'], request, signal);

  impact(of: Graph, nodeId: string, signal?: AbortSignal): Promise<Impact> {
    const slim = {
      schemaVersion: of.schemaVersion, revision: of.revision,
      nodes: of.nodes.map(({ id, kind }) => ({ id, kind })), edges: of.edges.map(({ from, to }) => ({ from, to })),
    };
    return this.call(impact, ['impact'], { nodeId, graph: slim }, signal);
  }
}
