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

type FilterName = 'default' | 'upper' | 'lower' | 'title' | 'capitalize' | 'trim' | 'join';

interface FilterCall {
  name: FilterName;
  /** The quoted string argument, if one was given: `default("n/a")`, `join(", ")`. */
  arg?: string;
}

type AstNode =
  | { type: 'text'; value: string }
  | { type: 'var'; path: string[]; filters: FilterCall[]; raw: string; line: number; column: number }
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
const FOR_TAG_REGEX = /^for\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+in\s+([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)$/;
const IF_TAG_REGEX = /^(?:if|elif)\s+(not\s+)?([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)$/;
/** A variable path at the start of an expression, plus the whitespace after it. */
const EXPRESSION_PATH_REGEX = /^([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)\s*/;
/** One `| name` or `| name("arg")` filter call, matched at `lastIndex`. */
const FILTER_CALL_REGEX = /\|\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')?\s*\)\s*)?/y;
const SUPPORTED_FILTERS: ReadonlySet<string> = new Set<FilterName>(['default', 'upper', 'lower', 'title', 'capitalize', 'trim', 'join']);
const SUPPORTED_FILTER_LIST = 'default, upper, lower, title, capitalize, trim, join';
/**
 * Unmistakably Jinja2 constructs: a known block tag, or `{{ name }}` followed by a
 * filter, a call or a (whitespace-control) close. Used to keep a Jinja2 file that
 * fails to compile from being detected as Python.
 */
const JINJA_MARKER_REGEX =
  /\{%-?\s*(?:if|elif|else|endif|for|endfor|set|endset|macro|endmacro|block|endblock|extends|include|import|from|with|endwith|filter|endfilter|raw|endraw|call|endcall)\b|\{\{-?\s*[a-zA-Z_][a-zA-Z0-9_.]*\s*(?:\||\(|-?\}\})/;
// Lookups only read own properties (hasOwnProperty), so `constructor` or `prototype`
// are ordinary variable names. `__proto__` stays blocked as defense in depth.
const FORBIDDEN_KEYS = new Set(['__proto__']);
const MULTILINE_NAME_REGEX = /(snippet|code|context|text|body|content|items|list|diff)/i;

export function isMultilineVariable(name: string): boolean {
  return MULTILINE_NAME_REGEX.test(name);
}

type Locate = (index: number) => { line: number; column: number };

/**
 * Map string offsets to 1-based line/column. Line starts are indexed once per
 * source (on first use) and looked up by binary search, so locating every node of a
 * large template stays linear overall instead of rescanning from the start each time.
 */
function createLocator(source: string): Locate {
  let lineStarts: number[] | null = null;
  return (index) => {
    if (!lineStarts) {
      lineStarts = [0];
      for (let i = 0; i < source.length; i++) {
        if (source.charCodeAt(i) === 10) lineStarts.push(i + 1);
      }
    }
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: index - lineStarts[lo] + 1 };
  };
}

function fail(mode: SyntaxMode, message: string, locate: Locate, index: number, editorSegments: EditorSegment[]): CompileFailure {
  const { line, column } = locate(index);
  return {
    ok: false,
    mode,
    error: { message, line, column },
    editorSegments,
  };
}

function unescapeStringLiteral(value: string): string {
  return value.replace(/\\(.)/g, (_, ch: string) => (ch === 'n' ? '\n' : ch === 't' ? '\t' : ch));
}

/**
 * Parse the inside of `{{ ... }}`: a variable path followed by zero or more filters
 * from a small allowlist. Anything else (expressions, unknown filters) is an error.
 */
function parseVarExpression(expr: string): { path: string[]; filters: FilterCall[] } | { error: string } {
  const head = EXPRESSION_PATH_REGEX.exec(expr);
  if (!head) return { error: `Invalid variable expression "${expr}"` };

  const filters: FilterCall[] = [];
  let pos = head[0].length;
  while (pos < expr.length) {
    FILTER_CALL_REGEX.lastIndex = pos;
    const match = FILTER_CALL_REGEX.exec(expr);
    if (!match) return { error: `Invalid variable expression "${expr}"` };
    const name = match[1] === 'd' ? 'default' : match[1];
    if (!SUPPORTED_FILTERS.has(name)) {
      return { error: `Filter "${match[1]}" is not supported (supported: ${SUPPORTED_FILTER_LIST})` };
    }
    const rawArg = match[2] ?? match[3];
    filters.push({
      name: name as FilterName,
      arg: rawArg === undefined ? undefined : unescapeStringLiteral(rawArg),
    });
    pos = FILTER_CALL_REGEX.lastIndex;
  }

  return { path: head[1].split('.'), filters };
}

/**
 * Split a delimiter's inner text into its whitespace-control markers and content:
 * `{{- name -}}` has inner `- name -`.
 */
function splitTrimMarkers(innerRaw: string): { trimBefore: boolean; trimAfter: boolean; inner: string } {
  let inner = innerRaw;
  const trimBefore = inner.startsWith('-');
  if (trimBefore) inner = inner.slice(1);
  const trimAfter = inner.endsWith('-');
  if (trimAfter) inner = inner.slice(0, -1);
  return { trimBefore, trimAfter, inner: inner.trim() };
}

function parseJinja2(source: string): CompileResult {
  interface RawToken {
    kind: 'text' | 'var' | 'block' | 'comment';
    raw: string;
    inner: string;
    index: number;
  }

  const locate = createLocator(source);
  const tokens: RawToken[] = [];
  const editorSegments: EditorSegment[] = [];
  let pos = 0;
  // Whitespace control: `-}}`/`-%}`/`-#}` strips whitespace at the start of the next
  // text; `{{-`/`{%-`/`{#-` strips it from the end of the previous text. The editor
  // keeps the raw source either way; only the rendered text is trimmed.
  let trimNextText = false;

  function pushText(text: string, index: number) {
    editorSegments.push({ type: 'text', raw: text });
    const value = trimNextText ? text.replace(/^\s+/, '') : text;
    trimNextText = false;
    tokens.push({ kind: 'text', raw: value, inner: value, index });
  }

  function trimPreviousText() {
    const prev = tokens[tokens.length - 1];
    if (prev?.kind === 'text') {
      prev.raw = prev.raw.replace(/\s+$/, '');
      prev.inner = prev.raw;
    }
  }

  // Next position of each opener. Each is searched again only once the cursor has
  // passed it, so an opener kind that never appears is not rescanned to the end of
  // the source on every token (which made long templates quadratic). -1 means none.
  let nextVar = -2;
  let nextBlock = -2;
  let nextComment = -2;

  while (pos < source.length) {
    // Find the earliest opener. Like real Jinja2, a stray "}}" or "%}" outside an
    // expression is plain text (prompts often contain JSON or code).
    if (nextVar !== -1 && nextVar < pos) nextVar = source.indexOf('{{', pos);
    if (nextBlock !== -1 && nextBlock < pos) nextBlock = source.indexOf('{%', pos);
    if (nextComment !== -1 && nextComment < pos) nextComment = source.indexOf('{#', pos);

    const candidates = [nextVar, nextBlock, nextComment].filter((i) => i !== -1);
    if (candidates.length === 0) {
      pushText(source.slice(pos), pos);
      break;
    }

    const earliest = Math.min(...candidates);
    if (earliest > pos) {
      pushText(source.slice(pos, earliest), pos);
    }

    if (earliest === nextVar) {
      const closeIdx = source.indexOf('}}', earliest + 2);
      if (closeIdx === -1) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed variable expression "{{"', locate, earliest, editorSegments);
      }
      const raw = source.slice(earliest, closeIdx + 2);
      const { trimBefore, trimAfter, inner } = splitTrimMarkers(source.slice(earliest + 2, closeIdx));
      if (inner.includes('{{') || inner.includes('{%')) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed variable expression "{{"', locate, earliest, editorSegments);
      }
      if (trimBefore) trimPreviousText();
      tokens.push({ kind: 'var', raw, inner, index: earliest });
      editorSegments.push({ type: 'variable', raw, name: inner });
      trimNextText = trimAfter;
      pos = closeIdx + 2;
    } else if (earliest === nextBlock) {
      const closeIdx = source.indexOf('%}', earliest + 2);
      if (closeIdx === -1) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed block tag "{%"', locate, earliest, editorSegments);
      }
      const raw = source.slice(earliest, closeIdx + 2);
      const { trimBefore, trimAfter, inner } = splitTrimMarkers(source.slice(earliest + 2, closeIdx));
      if (inner.includes('{%') || inner.includes('{{')) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed block tag "{%"', locate, earliest, editorSegments);
      }
      if (trimBefore) trimPreviousText();
      tokens.push({ kind: 'block', raw, inner, index: earliest });
      editorSegments.push({ type: 'tag', raw });
      trimNextText = trimAfter;
      pos = closeIdx + 2;
    } else if (earliest === nextComment) {
      const closeIdx = source.indexOf('#}', earliest + 2);
      if (closeIdx === -1) {
        editorSegments.push({ type: 'text', raw: source.slice(earliest) });
        return fail('jinja2', 'Unclosed comment "{#"', locate, earliest, editorSegments);
      }
      const raw = source.slice(earliest, closeIdx + 2);
      const { trimBefore, trimAfter } = splitTrimMarkers(source.slice(earliest + 2, closeIdx));
      if (trimBefore) trimPreviousText();
      tokens.push({ kind: 'comment', raw, inner: source.slice(earliest + 2, closeIdx), index: earliest });
      editorSegments.push({ type: 'text', raw });
      trimNextText = trimAfter;
      pos = closeIdx + 2;
    }
  }

  // Parse token stream into AST
  let cursor = 0;

  interface BlockResult {
    nodes: AstNode[];
    /** Keyword of the tag that ended the block (`else`, `endif`, ...), or null at EOF. */
    stoppedBy: string | null;
    stopToken: RawToken | null;
  }

  function tagKeyword(tag: string): string {
    return tag.split(/\s+/, 1)[0];
  }

  function parseBlock(stopKeywords: string[]): BlockResult | CompileFailure {
    const nodes: AstNode[] = [];
    while (cursor < tokens.length) {
      const tok = tokens[cursor];
      if (tok.kind === 'comment') {
        cursor += 1;
        continue;
      }
      if (tok.kind === 'text') {
        if (tok.raw) nodes.push({ type: 'text', value: tok.raw });
        cursor += 1;
        continue;
      }
      if (tok.kind === 'var') {
        if (!tok.inner) {
          return fail('jinja2', 'Empty variable expression "{{ }}"', locate, tok.index, editorSegments);
        }
        const expr = parseVarExpression(tok.inner);
        if ('error' in expr) {
          return fail('jinja2', expr.error, locate, tok.index, editorSegments);
        }
        const { line, column } = locate(tok.index);
        nodes.push({
          type: 'var',
          path: expr.path,
          filters: expr.filters,
          raw: tok.raw,
          line,
          column,
        });
        cursor += 1;
        continue;
      }

      // tok.kind === 'block'
      const tag = tok.inner;
      const keyword = tagKeyword(tag);
      if (stopKeywords.includes(keyword)) {
        // `elif` carries a condition; the closing keywords must stand alone
        if (keyword !== 'elif' && tag !== keyword) {
          return fail('jinja2', `Invalid tag "${tok.raw}"`, locate, tok.index, editorSegments);
        }
        cursor += 1;
        return { nodes, stoppedBy: keyword, stopToken: tok };
      }

      if (keyword === 'endfor' || keyword === 'endif' || keyword === 'else' || keyword === 'elif') {
        return fail('jinja2', `Unexpected "${tok.raw}" without matching opening block`, locate, tok.index, editorSegments);
      }

      if (keyword === 'for') {
        const match = FOR_TAG_REGEX.exec(tag);
        if (!match) {
          return fail('jinja2', `Invalid for loop syntax "${tok.raw}"`, locate, tok.index, editorSegments);
        }
        const itemName = match[1];
        const iterablePath = match[2].split('.');
        const { line, column } = locate(tok.index);
        cursor += 1;
        const bodyRes = parseBlock(['else', 'endfor']);
        if ('ok' in bodyRes) return bodyRes;
        let elseBody: AstNode[] = [];
        if (bodyRes.stoppedBy === 'else') {
          const elseRes = parseBlock(['endfor']);
          if ('ok' in elseRes) return elseRes;
          if (elseRes.stoppedBy !== 'endfor') {
            return fail('jinja2', 'Unclosed "for" block: missing "{% endfor %}"', locate, tok.index, editorSegments);
          }
          elseBody = elseRes.nodes;
        } else if (bodyRes.stoppedBy !== 'endfor') {
          return fail('jinja2', 'Unclosed "for" block: missing "{% endfor %}"', locate, tok.index, editorSegments);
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

      if (keyword === 'if') {
        cursor += 1;
        const ifNode = parseIfChain(tok, tok);
        if ('ok' in ifNode) return ifNode;
        nodes.push(ifNode);
        continue;
      }

      return fail('jinja2', `Unsupported block tag "${tok.raw}"`, locate, tok.index, editorSegments);
    }

    return { nodes, stoppedBy: null, stopToken: null };
  }

  /**
   * Parse an `if` (or `elif`) branch whose tag is `condTok`, through the shared
   * `{% endif %}`. `elif` desugars to a nested `if` in the else branch.
   */
  function parseIfChain(condTok: RawToken, openTok: RawToken): AstNode | CompileFailure {
    const match = IF_TAG_REGEX.exec(condTok.inner);
    if (!match) {
      return fail('jinja2', `Invalid if condition syntax "${condTok.raw}"`, locate, condTok.index, editorSegments);
    }
    const negated = Boolean(match[1]);
    const condPath = match[2].split('.');
    const { line, column } = locate(condTok.index);

    const thenRes = parseBlock(['elif', 'else', 'endif']);
    if ('ok' in thenRes) return thenRes;

    let elseBody: AstNode[] = [];
    if (thenRes.stoppedBy === 'elif' && thenRes.stopToken) {
      const nested = parseIfChain(thenRes.stopToken, openTok);
      if ('ok' in nested) return nested;
      elseBody = [nested];
    } else if (thenRes.stoppedBy === 'else') {
      const elseRes = parseBlock(['endif']);
      if ('ok' in elseRes) return elseRes;
      if (elseRes.stoppedBy !== 'endif') {
        return fail('jinja2', 'Unclosed "if" block: missing "{% endif %}"', locate, openTok.index, editorSegments);
      }
      elseBody = elseRes.nodes;
    } else if (thenRes.stoppedBy !== 'endif') {
      return fail('jinja2', 'Unclosed "if" block: missing "{% endif %}"', locate, openTok.index, editorSegments);
    }

    return {
      type: 'if',
      negated,
      condPath,
      thenBody: thenRes.nodes,
      elseBody,
      line,
      column,
    };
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
  const locate = createLocator(source);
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
      return fail('python', 'Unmatched closing brace "}"', locate, earliest, editorSegments);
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
      return fail('python', 'Unclosed placeholder "{"', locate, earliest, editorSegments);
    }

    const raw = source.slice(earliest, closeIdx + 1);
    const inner = source.slice(earliest + 1, closeIdx);
    if (inner.includes('{')) {
      editorSegments.push({ type: 'text', raw: source.slice(earliest) });
      return fail('python', 'Unclosed placeholder "{"', locate, earliest, editorSegments);
    }
    if (!inner.trim()) {
      editorSegments.push({ type: 'text', raw: source.slice(earliest) });
      return fail('python', 'Empty placeholder "{}" is not allowed', locate, earliest, editorSegments);
    }
    if (!IDENTIFIER_REGEX.test(inner)) {
      editorSegments.push({ type: 'text', raw: source.slice(earliest) });
      return fail('python', `Invalid placeholder name "${inner}"`, locate, earliest, editorSegments);
    }

    const { line, column } = locate(earliest);
    ast.push({
      type: 'var',
      path: [inner],
      filters: [],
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
        // `{{ tags | join(", ") }}` expects a list, so offer the list input for it
        const joined = node.filters.some((f) => f.name === 'join');
        note(node.path, bound, joined ? 'iterable' : 'value');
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

function isBlank(val: TemplateValue): boolean {
  return val === undefined || val === null || (typeof val === 'string' && val.trim().length === 0);
}

function toText(val: TemplateValue): string {
  return typeof val === 'string' ? val : String(val);
}

/**
 * Apply a filter chain. `default` fills a blank value (an empty form field counts as
 * blank, unlike Jinja2's undefined-only default); other filters leave a blank value
 * alone so it still shows as missing.
 */
function applyFilters(val: TemplateValue, filters: FilterCall[]): { value: TemplateValue; defaulted: boolean } {
  let current = val;
  let defaulted = false;
  for (const filter of filters) {
    if (filter.name === 'default') {
      if (isBlank(current)) {
        current = filter.arg ?? '';
        defaulted = true;
      }
      continue;
    }
    if (isBlank(current)) continue;
    switch (filter.name) {
      case 'upper':
        current = toText(current).toUpperCase();
        break;
      case 'lower':
        current = toText(current).toLowerCase();
        break;
      case 'trim':
        current = toText(current).trim();
        break;
      case 'capitalize': {
        const text = toText(current);
        current = text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
        break;
      }
      case 'title':
        current = toText(current).replace(/[^\s\-_]+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
        break;
      case 'join':
        current = toIterable(current).map(toText).join(filter.arg ?? '');
        break;
    }
  }
  return { value: current, defaulted };
}

function renderAstToSegments(nodes: AstNode[], scope: TemplateValues, bound: Set<string>): RenderedSegment[] {
  const out: RenderedSegment[] = [];

  for (const node of nodes) {
    if (node.type === 'text') {
      out.push({ type: 'text', text: node.value });
    } else if (node.type === 'var') {
      const looked = lookup(node.path, scope, bound);
      const { value: val, defaulted } =
        node.filters.length > 0 ? applyFilters(looked, node.filters) : { value: looked, defaulted: false };
      const key = node.path.join('.');
      const isBound = bound.has(node.path[0]);

      if (!isBlank(val)) {
        const text = toText(val);
        out.push({
          type: isBound ? 'text' : 'filled',
          text,
          name: key,
          // Lay out as a block only when the value spans lines, so the preview matches
          // the copied text (a name like `text` alone must not break the sentence)
          multiline: !isBound && text.includes('\n'),
        });
      } else if (defaulted || (isBound && node.path.length === 1)) {
        // `| default("")` on an empty value, or an empty loop item: renders as
        // nothing, like Jinja2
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
  const usesBlockTags = jinja.ok && jinja.editorSegments.some((seg) => seg.type === 'tag');
  if (usesBlockTags) return 'jinja2';
  // A Jinja2 file using syntax this parser does not support still is Jinja2: report
  // its error in Jinja2 mode rather than silently reading `{{ x | f }}` as Python
  // escapes because a stray `{x}` or `${x}` happens to compile there.
  if (!jinja.ok && JINJA_MARKER_REGEX.test(source)) return 'jinja2';

  const python = compileTemplate(source, 'python');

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
