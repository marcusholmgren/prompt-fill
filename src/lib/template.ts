export type SyntaxMode = 'python' | 'jinja2';

export interface TemplateError {
  message: string;
  line: number;
  column: number;
}

export interface EditorSegment {
  type: 'text' | 'variable' | 'tag';
  raw: string;
  name?: string;
}

export interface RenderedSegment {
  type: 'text' | 'filled' | 'missing';
  text: string;
  name?: string;
  multiline?: boolean;
}

export type TemplateValue = string | number | boolean | null | undefined | TemplateValue[] | { [key: string]: TemplateValue };
export type TemplateValues = Record<string, TemplateValue>;

type AstNode =
  | { type: 'text'; value: string }
  | { type: 'var'; path: string[]; raw: string; line: number; column: number }
  | { type: 'for'; itemName: string; iterablePath: string[]; body: AstNode[]; elseBody: AstNode[]; line: number; column: number }
  | { type: 'if'; negated: boolean; condPath: string[]; thenBody: AstNode[]; elseBody: AstNode[]; line: number; column: number };

/**
 * How an external variable is used by the template:
 * - `value`: interpolated into the output (`{{ name }}`)
 * - `iterable`: looped over (`{% for x in name %}`); entered as a comma/newline list
 * - `condition`: only tested by `{% if %}`; empty is a valid (false) state
 */
export type VariableRole = 'value' | 'iterable' | 'condition';

export interface CompileSuccess {
  ok: true;
  mode: SyntaxMode;
  ast: AstNode[];
  /**
   * External variable keys in order of first appearance. Dotted paths that are not
   * rooted in a loop variable are kept whole (`user.name`), because form values are
   * flat strings keyed by the full path.
   */
  variables: string[];
  variableRoles: Record<string, VariableRole>;
  editorSegments: EditorSegment[];
}

export interface CompileFailure {
  ok: false;
  mode: SyntaxMode;
  error: TemplateError;
  editorSegments: EditorSegment[];
}

export type CompileResult = CompileSuccess | CompileFailure;

const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const PATH_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*$/;
const FOR_TAG_REGEX = /^for\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+in\s+([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)$/;
const IF_TAG_REGEX = /^if\s+(not\s+)?([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MULTILINE_NAME_REGEX = /(snippet|code|context|text|body|content|items|list|diff)/i;

export function isMultilineVariable(name: string): boolean {
  return MULTILINE_NAME_REGEX.test(name);
}

function getLineAndColumn(source: string, index: number): { line: number; column: number } {
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < index && i < source.length; i++) {
    if (source.charCodeAt(i) === 10) {
      line += 1;
      lastNewline = i;
    }
  }
  return { line, column: index - lastNewline };
}

function fail(mode: SyntaxMode, message: string, source: string, index: number, editorSegments: EditorSegment[]): CompileFailure {
  const { line, column } = getLineAndColumn(source, index);
  return {
    ok: false,
    mode,
    error: { message, line, column },
    editorSegments,
  };
}

function parseJinja2(source: string): CompileResult {
  interface RawToken {
    kind: 'text' | 'var' | 'block' | 'comment';
    raw: string;
    inner: string;
    index: number;
  }

  const tokens: RawToken[] = [];
  const editorSegments: EditorSegment[] = [];
  let pos = 0;

  while (pos < source.length) {
    // Find the earliest opener. Like real Jinja2, a stray "}}" or "%}" outside an
    // expression is plain text (prompts often contain JSON or code).
    const nextVar = source.indexOf('{{', pos);
    const nextBlock = source.indexOf('{%', pos);
    const nextComment = source.indexOf('{#', pos);

    const candidates = [nextVar, nextBlock, nextComment].filter((i) => i !== -1);
    if (candidates.length === 0) {
      const rest = source.slice(pos);
      tokens.push({ kind: 'text', raw: rest, inner: rest, index: pos });
      editorSegments.push({ type: 'text', raw: rest });
      break;
    }

    const earliest = Math.min(...candidates);
    if (earliest > pos) {
      const text = source.slice(pos, earliest);
      tokens.push({ kind: 'text', raw: text, inner: text, index: pos });
      editorSegments.push({ type: 'text', raw: text });
    }

    if (earliest === nextVar) {
      const closeIdx = source.indexOf('}}', earliest + 2);
      if (closeIdx === -1) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed variable expression "{{"', source, earliest, editorSegments);
      }
      const raw = source.slice(earliest, closeIdx + 2);
      const inner = source.slice(earliest + 2, closeIdx).trim();
      if (inner.includes('{{') || inner.includes('{%')) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed variable expression "{{"', source, earliest, editorSegments);
      }
      tokens.push({ kind: 'var', raw, inner, index: earliest });
      editorSegments.push({ type: 'variable', raw, name: inner });
      pos = closeIdx + 2;
    } else if (earliest === nextBlock) {
      const closeIdx = source.indexOf('%}', earliest + 2);
      if (closeIdx === -1) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed block tag "{%"', source, earliest, editorSegments);
      }
      const raw = source.slice(earliest, closeIdx + 2);
      const inner = source.slice(earliest + 2, closeIdx).trim();
      if (inner.includes('{%') || inner.includes('{{')) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed block tag "{%"', source, earliest, editorSegments);
      }
      tokens.push({ kind: 'block', raw, inner, index: earliest });
      editorSegments.push({ type: 'tag', raw });
      pos = closeIdx + 2;
    } else if (earliest === nextComment) {
      const closeIdx = source.indexOf('#}', earliest + 2);
      if (closeIdx === -1) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed comment "{#"', source, earliest, editorSegments);
      }
      const raw = source.slice(earliest, closeIdx + 2);
      tokens.push({ kind: 'comment', raw, inner: source.slice(earliest + 2, closeIdx), index: earliest });
      editorSegments.push({ type: 'text', raw });
      pos = closeIdx + 2;
    }
  }

  // Parse token stream into AST
  let cursor = 0;

  function parseBlock(stopTags: string[]): { nodes: AstNode[]; stoppedBy: string | null } | CompileFailure {
    const nodes: AstNode[] = [];
    while (cursor < tokens.length) {
      const tok = tokens[cursor];
      if (tok.kind === 'comment') {
        cursor += 1;
        continue;
      }
      if (tok.kind === 'text') {
        nodes.push({ type: 'text', value: tok.raw });
        cursor += 1;
        continue;
      }
      if (tok.kind === 'var') {
        if (!tok.inner) {
          return fail('jinja2', 'Empty variable expression "{{ }}"', source, tok.index, editorSegments);
        }
        if (!PATH_REGEX.test(tok.inner)) {
          return fail('jinja2', `Invalid variable expression "${tok.inner}"`, source, tok.index, editorSegments);
        }
        const { line, column } = getLineAndColumn(source, tok.index);
        nodes.push({
          type: 'var',
          path: tok.inner.split('.'),
          raw: tok.raw,
          line,
          column,
        });
        cursor += 1;
        continue;
      }

      // tok.kind === 'block'
      const tag = tok.inner;
      if (stopTags.includes(tag)) {
        cursor += 1;
        return { nodes, stoppedBy: tag };
      }

      if (tag === 'endfor' || tag === 'endif' || tag === 'else') {
        return fail('jinja2', `Unexpected "{% ${tag} %}" without matching opening block`, source, tok.index, editorSegments);
      }

      if (tag.startsWith('for ') || tag === 'for') {
        const match = FOR_TAG_REGEX.exec(tag);
        if (!match) {
          return fail('jinja2', `Invalid for loop syntax "{% ${tag} %}"`, source, tok.index, editorSegments);
        }
        const itemName = match[1];
        const iterablePath = match[2].split('.');
        const { line, column } = getLineAndColumn(source, tok.index);
        cursor += 1;
        const bodyRes = parseBlock(['else', 'endfor']);
        if ('ok' in bodyRes) return bodyRes;
        let elseBody: AstNode[] = [];
        if (bodyRes.stoppedBy === 'else') {
          const elseRes = parseBlock(['endfor']);
          if ('ok' in elseRes) return elseRes;
          if (elseRes.stoppedBy !== 'endfor') {
            return fail('jinja2', 'Unclosed "for" block: missing "{% endfor %}"', source, tok.index, editorSegments);
          }
          elseBody = elseRes.nodes;
        } else if (bodyRes.stoppedBy !== 'endfor') {
          return fail('jinja2', 'Unclosed "for" block: missing "{% endfor %}"', source, tok.index, editorSegments);
        }
        nodes.push({
          type: 'for',
          itemName,
          iterablePath,
          body: bodyRes.nodes,
          elseBody,
          line,
          column,
        });
        continue;
      }

      if (tag.startsWith('if ') || tag === 'if') {
        const match = IF_TAG_REGEX.exec(tag);
        if (!match) {
          return fail('jinja2', `Invalid if condition syntax "{% ${tag} %}"`, source, tok.index, editorSegments);
        }
        const negated = Boolean(match[1]);
        const condPath = match[2].split('.');
        const { line, column } = getLineAndColumn(source, tok.index);
        cursor += 1;
        const thenRes = parseBlock(['else', 'endif']);
        if ('ok' in thenRes) return thenRes;
        let elseBody: AstNode[] = [];
        if (thenRes.stoppedBy === 'else') {
          const elseRes = parseBlock(['endif']);
          if ('ok' in elseRes) return elseRes;
          if (elseRes.stoppedBy !== 'endif') {
            return fail('jinja2', 'Unclosed "if" block: missing "{% endif %}"', source, tok.index, editorSegments);
          }
          elseBody = elseRes.nodes;
        } else if (thenRes.stoppedBy !== 'endif') {
          return fail('jinja2', 'Unclosed "if" block: missing "{% endif %}"', source, tok.index, editorSegments);
        }
        nodes.push({
          type: 'if',
          negated,
          condPath,
          thenBody: thenRes.nodes,
          elseBody,
          line,
          column,
        });
        continue;
      }

      return fail('jinja2', `Unknown or unsupported block tag "{% ${tag || ''} %}"`, source, tok.index, editorSegments);
    }

    return { nodes, stoppedBy: null };
  }

  const parsed = parseBlock([]);
  if ('ok' in parsed) return parsed;

  const { variables, variableRoles } = collectVariablesFromAst(parsed.nodes);
  return {
    ok: true,
    mode: 'jinja2',
    ast: parsed.nodes,
    variables,
    variableRoles,
    editorSegments,
  };
}

function parsePython(source: string): CompileResult {
  const ast: AstNode[] = [];
  const editorSegments: EditorSegment[] = [];
  let pos = 0;

  while (pos < source.length) {
    const nextOpen = source.indexOf('{', pos);
    const nextClose = source.indexOf('}', pos);

    if (nextOpen === -1 && nextClose === -1) {
      const rest = source.slice(pos);
      ast.push({ type: 'text', value: rest });
      editorSegments.push({ type: 'text', raw: rest });
      break;
    }

    const earliest =
      nextOpen === -1 ? nextClose : nextClose === -1 ? nextOpen : Math.min(nextOpen, nextClose);

    if (earliest > pos) {
      const text = source.slice(pos, earliest);
      ast.push({ type: 'text', value: text });
      editorSegments.push({ type: 'text', raw: text });
    }

    if (earliest === nextClose) {
      if (source[earliest + 1] === '}') {
        ast.push({ type: 'text', value: '}' });
        editorSegments.push({ type: 'text', raw: '}}' });
        pos = earliest + 2;
        continue;
      }
      editorSegments.push({ type: 'text', raw: source.slice(earliest) });
      return fail('python', 'Unmatched closing brace "}"', source, earliest, editorSegments);
    }

    // earliest === nextOpen
    if (source[earliest + 1] === '{') {
      ast.push({ type: 'text', value: '{' });
      editorSegments.push({ type: 'text', raw: '{{' });
      pos = earliest + 2;
      continue;
    }

    const closeIdx = source.indexOf('}', earliest + 1);
    if (closeIdx === -1) {
      editorSegments.push({ type: 'text', raw: source.slice(earliest) });
      return fail('python', 'Unclosed placeholder "{"', source, earliest, editorSegments);
    }

    const raw = source.slice(earliest, closeIdx + 1);
    const inner = source.slice(earliest + 1, closeIdx);
    if (inner.includes('{')) {
      editorSegments.push({ type: 'text', raw: source.slice(earliest) });
      return fail('python', 'Unclosed placeholder "{"', source, earliest, editorSegments);
    }
    if (!inner.trim()) {
      editorSegments.push({ type: 'text', raw: source.slice(earliest) });
      return fail('python', 'Empty placeholder "{}" is not allowed', source, earliest, editorSegments);
    }
    if (!IDENTIFIER_REGEX.test(inner)) {
      editorSegments.push({ type: 'text', raw: source.slice(earliest) });
      return fail('python', `Invalid placeholder name "${inner}"`, source, earliest, editorSegments);
    }

    const { line, column } = getLineAndColumn(source, earliest);
    ast.push({
      type: 'var',
      path: [inner],
      raw,
      line,
      column,
    });
    editorSegments.push({ type: 'variable', raw, name: inner });
    pos = closeIdx + 1;
  }

  const { variables, variableRoles } = collectVariablesFromAst(ast);
  return {
    ok: true,
    mode: 'python',
    ast,
    variables,
    variableRoles,
    editorSegments,
  };
}

const ROLE_PRIORITY: Record<VariableRole, number> = { condition: 0, iterable: 1, value: 2 };

function collectVariablesFromAst(nodes: AstNode[]): {
  variables: string[];
  variableRoles: Record<string, VariableRole>;
} {
  const variableRoles: Record<string, VariableRole> = Object.create(null);
  const order: string[] = [];

  function note(path: string[], bound: Set<string>, role: VariableRole) {
    if (!path[0] || bound.has(path[0])) return;
    const key = path.join('.');
    const existing = variableRoles[key];
    if (existing === undefined) {
      order.push(key);
      variableRoles[key] = role;
    } else if (ROLE_PRIORITY[role] > ROLE_PRIORITY[existing]) {
      variableRoles[key] = role;
    }
  }

  function walk(list: AstNode[], bound: Set<string>) {
    for (const node of list) {
      if (node.type === 'var') {
        note(node.path, bound, 'value');
      } else if (node.type === 'for') {
        note(node.iterablePath, bound, 'iterable');
        const childBound = new Set(bound);
        childBound.add(node.itemName);
        walk(node.body, childBound);
        walk(node.elseBody, bound);
      } else if (node.type === 'if') {
        note(node.condPath, bound, 'condition');
        walk(node.thenBody, bound);
        walk(node.elseBody, bound);
      }
    }
  }

  walk(nodes, new Set());
  return { variables: order, variableRoles: { ...variableRoles } };
}

function resolvePath(path: string[], scope: TemplateValues): TemplateValue {
  let current: TemplateValue = scope;
  for (const key of path) {
    if (FORBIDDEN_KEYS.has(key)) return undefined;
    if (current === null || current === undefined || typeof current !== 'object' || Array.isArray(current)) {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, key)) {
      return undefined;
    }
    current = (current as Record<string, TemplateValue>)[key];
  }
  return current;
}

/**
 * Look up a path. Unbound (external) paths first try the flat key the form stores
 * (`values["user.name"]`), then fall back to walking nested objects for API callers.
 */
function lookup(path: string[], scope: TemplateValues, bound: Set<string>): TemplateValue {
  if (path.some((key) => FORBIDDEN_KEYS.has(key))) return undefined;
  if (path.length > 1 && !bound.has(path[0])) {
    const flatKey = path.join('.');
    if (Object.prototype.hasOwnProperty.call(scope, flatKey)) {
      return scope[flatKey];
    }
  }
  return resolvePath(path, scope);
}

function isTruthy(val: TemplateValue): boolean {
  if (val === null || val === undefined || val === false || val === 0) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  if (Array.isArray(val)) return val.length > 0;
  return true;
}

function toIterable(val: TemplateValue): TemplateValue[] {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    const parts = trimmed.includes('\n') ? trimmed.split(/\r?\n/) : trimmed.split(',');
    return parts.map((p) => p.trim()).filter((p) => p.length > 0);
  }
  return [];
}

function renderAstToSegments(nodes: AstNode[], scope: TemplateValues, bound: Set<string>): RenderedSegment[] {
  const out: RenderedSegment[] = [];

  for (const node of nodes) {
    if (node.type === 'text') {
      out.push({ type: 'text', text: node.value });
    } else if (node.type === 'var') {
      const val = lookup(node.path, scope, bound);
      const key = node.path.join('.');
      const isBound = bound.has(node.path[0]);

      if (val !== undefined && val !== null && (typeof val !== 'string' || val.trim().length > 0)) {
        const text = typeof val === 'string' ? val : String(val);
        out.push({
          type: isBound ? 'text' : 'filled',
          text,
          name: key,
          multiline: !isBound && (isMultilineVariable(key) || text.includes('\n')),
        });
      } else if (isBound && node.path.length === 1) {
        // An empty loop item renders as nothing, like Jinja2
        out.push({ type: 'text', text: '' });
      } else {
        // Unfilled external variable, or attribute access on a loop item that has no
        // such attribute (e.g. `{{ f.name }}` when items are plain strings): keep the
        // placeholder visible instead of silently dropping it.
        out.push({
          type: 'missing',
          text: node.raw,
          name: key,
          multiline: !isBound && isMultilineVariable(key),
        });
      }
    } else if (node.type === 'for') {
      const rawIterable = lookup(node.iterablePath, scope, bound);
      const items = toIterable(rawIterable);
      if (items.length === 0) {
        out.push(...renderAstToSegments(node.elseBody, scope, bound));
      } else {
        const childBound = new Set(bound);
        childBound.add(node.itemName);
        for (const item of items) {
          const childScope: TemplateValues = { ...scope, [node.itemName]: item };
          out.push(...renderAstToSegments(node.body, childScope, childBound));
        }
      }
    } else if (node.type === 'if') {
      const val = lookup(node.condPath, scope, bound);
      const truthy = node.negated ? !isTruthy(val) : isTruthy(val);
      out.push(...renderAstToSegments(truthy ? node.thenBody : node.elseBody, scope, bound));
    }
  }

  return out;
}

/**
 * Safely compile a template without executing any code.
 */
export function compileTemplate(source: string, mode: SyntaxMode = 'jinja2'): CompileResult {
  return mode === 'python' ? parsePython(source) : parseJinja2(source);
}

/**
 * Infer whether a template uses Jinja2 (`{{ var }}`, `{% tag %}`) or Python (`{var}`)
 * syntax by compiling it both ways. Returns null when the template has no
 * placeholders or is genuinely ambiguous (e.g. Python `{{literal}}` escapes next to a
 * `{var}`), so callers can fall back to a stored or default mode instead of guessing.
 */
export function detectSyntaxMode(source: string): SyntaxMode | null {
  const jinja = compileTemplate(source, 'jinja2');
  const python = compileTemplate(source, 'python');
  const usesBlockTags = jinja.ok && jinja.editorSegments.some((seg) => seg.type === 'tag');
  if (usesBlockTags) return 'jinja2';

  const jinjaCount = jinja.ok ? jinja.variables.length : 0;
  const pythonCount = python.ok ? python.variables.length : 0;
  if (jinjaCount === 0 && pythonCount === 0) return null;
  if (jinjaCount > pythonCount) return 'jinja2';
  if (pythonCount > jinjaCount) return 'python';
  return null;
}

/**
 * Collect the distinct unresolved placeholders in rendered output.
 */
export function collectMissing(segments: RenderedSegment[]): string[] {
  const names = new Set<string>();
  for (const seg of segments) {
    if (seg.type === 'missing' && seg.name) names.add(seg.name);
  }
  return Array.from(names);
}

/**
 * Extract unique external variable names in order of first appearance.
 * Loop-bound names (e.g. `item` in `{% for item in items %}`) are excluded, and
 * dotted paths on external variables are returned whole (`user.name`).
 */
export function detectVariables(source: string, mode: SyntaxMode = 'jinja2'): string[] {
  const result = compileTemplate(source, mode);
  return result.ok ? result.variables : [];
}

/**
 * Render a compiled AST into rich segments for live preview.
 */
export function renderCompiledSegments(compiled: CompileSuccess, values: TemplateValues): RenderedSegment[] {
  return renderAstToSegments(compiled.ast, values, new Set());
}

/**
 * Render a template string to plain text. Throws if template has a syntax error.
 */
export function renderTemplate(source: string, values: TemplateValues, mode: SyntaxMode = 'jinja2'): string {
  const compiled = compileTemplate(source, mode);
  if (!compiled.ok) {
    throw new Error(`Template syntax error on line ${compiled.error.line}: ${compiled.error.message}`);
  }
  return renderCompiledSegments(compiled, values)
    .map((s) => s.text)
    .join('');
}
