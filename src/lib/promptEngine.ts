export type SyntaxMode = 'python' | 'jinja2';

export interface TemplateSegment {
  type: 'text' | 'variable';
  raw: string;
  name?: string;
}

export interface PersistedState {
  template: string;
  syntaxMode: SyntaxMode;
  values: Record<string, string>;
  activeFileName?: string | null;
  includeMarkdownMetadata?: boolean;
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

const PYTHON_REGEX = /\{([a-zA-Z0-9_]+)\}/g;
const STANDALONE_PYTHON_REGEX = /(?<!\{)\{([a-zA-Z0-9_]+)\}(?!\})/g;
const JINJA2_REGEX = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
const MULTILINE_NAME_REGEX = /(snippet|code|context|text|body|content)/i;
const SUPPORTED_TEMPLATE_FILE_REGEX = /\.(txt|md|markdown)$/i;

export function isSupportedTemplateFile(file: File): boolean {
  return SUPPORTED_TEMPLATE_FILE_REGEX.test(file.name);
}

/**
 * Inspect template text to auto-detect whether it uses Jinja2 {{var}} or Python {var} placeholders.
 * Returns null if no placeholders are found.
 */
export function detectSyntaxMode(template: string): SyntaxMode | null {
  const jinjaMatches = Array.from(template.matchAll(new RegExp(JINJA2_REGEX.source, 'g')));
  const stripped = template.replace(new RegExp(JINJA2_REGEX.source, 'g'), '');
  const pythonMatches = Array.from(stripped.matchAll(new RegExp(STANDALONE_PYTHON_REGEX.source, 'g')));

  if (jinjaMatches.length === 0 && pythonMatches.length === 0) {
    return null;
  }
  if (jinjaMatches.length >= pythonMatches.length) {
    return 'jinja2';
  }
  return 'python';
}

export function getSyntaxRegex(mode: SyntaxMode): RegExp {
  const source = mode === 'python' ? PYTHON_REGEX.source : JINJA2_REGEX.source;
  return new RegExp(source, 'g');
}

/**
 * Extract unique variable names in order of first appearance.
 */
export function extractVariables(template: string, mode: SyntaxMode): string[] {
  const regex = getSyntaxRegex(mode);
  const seen = new Set<string>();
  for (const match of template.matchAll(regex)) {
    const name = match[1];
    if (name) {
      seen.add(name);
    }
  }
  return Array.from(seen);
}

/**
 * Determine whether a variable should render as a multi-line textarea.
 */
export function isMultilineVariable(name: string): boolean {
  return MULTILINE_NAME_REGEX.test(name);
}

/**
 * Split template into ordered text and variable segments for highlighting and live preview.
 */
export function parseTemplateSegments(template: string, mode: SyntaxMode): TemplateSegment[] {
  const regex = getSyntaxRegex(mode);
  const segments: TemplateSegment[] = [];
  let lastIndex = 0;

  for (const match of template.matchAll(regex)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push({
        type: 'text',
        raw: template.slice(lastIndex, index),
      });
    }
    segments.push({
      type: 'variable',
      raw: match[0],
      name: match[1],
    });
    lastIndex = index + match[0].length;
  }

  if (lastIndex < template.length) {
    segments.push({
      type: 'text',
      raw: template.slice(lastIndex),
    });
  }

  return segments;
}

/**
 * Compile template into plain text for clipboard copy and metrics.
 */
export function compilePromptText(
  template: string,
  mode: SyntaxMode,
  values: Record<string, string>
): string {
  const segments = parseTemplateSegments(template, mode);
  return segments
    .map((seg) => {
      if (seg.type === 'text' || !seg.name) return seg.raw;
      const val = values[seg.name];
      return val && val.trim().length > 0 ? val : seg.raw;
    })
    .join('');
}

export function loadPersistedState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        template: DEFAULT_TEMPLATE,
        syntaxMode: DEFAULT_SYNTAX_MODE,
        values: { ...DEFAULT_VALUES },
        activeFileName: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      template: typeof parsed.template === 'string' ? parsed.template : DEFAULT_TEMPLATE,
      syntaxMode:
        parsed.syntaxMode === 'python' || parsed.syntaxMode === 'jinja2'
          ? parsed.syntaxMode
          : DEFAULT_SYNTAX_MODE,
      values:
        parsed.values && typeof parsed.values === 'object' && !Array.isArray(parsed.values)
          ? { ...parsed.values }
          : { ...DEFAULT_VALUES },
      activeFileName:
        typeof parsed.activeFileName === 'string' && parsed.activeFileName.length > 0
          ? parsed.activeFileName
          : null,
      includeMarkdownMetadata:
        typeof parsed.includeMarkdownMetadata === 'boolean'
          ? parsed.includeMarkdownMetadata
          : true,
    };
  } catch {
    return {
      template: DEFAULT_TEMPLATE,
      syntaxMode: DEFAULT_SYNTAX_MODE,
      values: { ...DEFAULT_VALUES },
      activeFileName: null,
      includeMarkdownMetadata: true,
    };
  }
}

export function savePersistedState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
