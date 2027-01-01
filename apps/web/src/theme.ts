import type { GraphNode } from '@bloodverse/protocol';

const LANGUAGES: Record<string, string> = {
  typescript: '#5b8def', javascript: '#cdb54a', python: '#4fa08b', blood: '#c9566b', go: '#6fa8c9', rust: '#c07f52', java: '#b0713f',
  kotlin: '#9a78d0', swift: '#d6795a', c: '#7d8fb3', cpp: '#8a7fc0', csharp: '#7aa35a', ruby: '#b5525c', php: '#8489bd', vue: '#5fa777',
  svelte: '#cf6b45', css: '#a86fb5', html: '#c4714f', markdown: '#8b95a1', json: '#78818c', yaml: '#78818c', toml: '#78818c', shell: '#7f9a68',
  powershell: '#5a7fae', sql: '#a89163',
};
export const languageColor = (language = 'unknown') => LANGUAGES[language] ?? '#68717c';

const LABELS: Record<string, string> = {
  typescript: 'TypeScript', javascript: 'JavaScript', css: 'CSS', html: 'HTML', json: 'JSON', yaml: 'YAML', toml: 'TOML', sql: 'SQL', xml: 'XML',
  php: 'PHP', cpp: 'C++', csharp: 'C#', powershell: 'PowerShell', cmake: 'CMake', unknown: 'Other',
};
export const languageLabel = (language = 'unknown') => LABELS[language] ?? language.charAt(0).toUpperCase() + language.slice(1);

export type Mark = 'added' | 'modified' | 'problem';
export const MARK: Record<Mark, { color: string; glyph: string; label: string }> = {
  added: { color: '#62c073', glyph: '▲', label: 'Added or untracked' },
  modified: { color: '#e0a63c', glyph: '●', label: 'Modified or renamed' },
  problem: { color: '#ee6a63', glyph: '◆', label: 'Parse error or conflict' },
};
export const DELETED = { color: '#ee6a63', glyph: '✕', label: 'Deleted' };

/** Every state has its own shape as well as its colour. */
export function markOf(node: GraphNode, hasError: boolean): Mark | null {
  if (hasError || node.gitStatus === 'conflicted') return 'problem';
  if (node.gitStatus === 'added' || node.gitStatus === 'untracked') return 'added';
  if (node.gitStatus === 'modified' || node.gitStatus === 'renamed') return 'modified';
  return null;
}

export const ANALYSIS: Record<string, string> = { 'outline-imports': 'Outline + imports', outline: 'Outline only', basic: 'Basic' };
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
