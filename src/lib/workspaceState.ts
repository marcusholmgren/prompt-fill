import type { SyntaxMode } from './template';

export type { SyntaxMode } from './template';

export interface PersistedState {
  template: string;
  syntaxMode: SyntaxMode;
  values: Record<string, string>;
  activeFileName: string | null;
  includeMarkdownMetadata: boolean;
  /** Used when a loaded file or new library prompt has no detectable syntax. */
  defaultSyntaxMode: SyntaxMode;
}

export const STORAGE_KEY = 'promptfill_workspace_v1';

export const DEFAULT_TEMPLATE = `Act as a {{role}} with 10 years of experience. Review the following {{language}} code for security vulnerabilities and performance bottlenecks. Format your feedback as {{output_format}}.

Code:
{{code_snippet}}`;

export const DEFAULT_VALUES: Record<string, string> = {
  role: 'Senior AppSec Engineer',
  language: 'TypeScript',
};

export const DEFAULT_SYNTAX_MODE: SyntaxMode = 'jinja2';

const SUPPORTED_TEMPLATE_FILE_REGEX = /\.(txt|md|markdown)$/i;

export function isSupportedTemplateFile(file: File): boolean {
  return SUPPORTED_TEMPLATE_FILE_REGEX.test(file.name);
}

function isSyntaxMode(value: unknown): value is SyntaxMode {
  return value === 'python' || value === 'jinja2';
}

/**
 * Keep only string entries: a hand-edited or corrupted value (number, object, null)
 * would otherwise crash every `.trim()` call in the UI on startup.
 */
export function sanitizeValues(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') clean[key] = value;
  }
  return clean;
}

function defaultState(): PersistedState {
  return {
    template: DEFAULT_TEMPLATE,
    syntaxMode: DEFAULT_SYNTAX_MODE,
    values: { ...DEFAULT_VALUES },
    activeFileName: null,
    includeMarkdownMetadata: true,
    defaultSyntaxMode: DEFAULT_SYNTAX_MODE,
  };
}

export function parsePersistedState(raw: string | null): PersistedState {
  if (!raw) return defaultState();
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof PersistedState, unknown>> | null;
    if (!parsed || typeof parsed !== 'object') return defaultState();
    return {
      template: typeof parsed.template === 'string' ? parsed.template : DEFAULT_TEMPLATE,
      syntaxMode: isSyntaxMode(parsed.syntaxMode) ? parsed.syntaxMode : DEFAULT_SYNTAX_MODE,
      values: sanitizeValues(parsed.values) ?? { ...DEFAULT_VALUES },
      activeFileName:
        typeof parsed.activeFileName === 'string' && parsed.activeFileName.length > 0
          ? parsed.activeFileName
          : null,
      includeMarkdownMetadata:
        typeof parsed.includeMarkdownMetadata === 'boolean' ? parsed.includeMarkdownMetadata : true,
      defaultSyntaxMode: isSyntaxMode(parsed.defaultSyntaxMode)
        ? parsed.defaultSyntaxMode
        : DEFAULT_SYNTAX_MODE,
    };
  } catch {
    return defaultState();
  }
}

export function loadPersistedState(): PersistedState {
  try {
    return parsePersistedState(localStorage.getItem(STORAGE_KEY));
  } catch {
    // localStorage itself can throw (blocked storage, sandboxed iframe)
    return defaultState();
  }
}

/**
 * Persist workspace state. Returns false when the write failed (quota exceeded,
 * storage blocked) so the UI can stop claiming the workspace is saved.
 */
export function savePersistedState(state: PersistedState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
