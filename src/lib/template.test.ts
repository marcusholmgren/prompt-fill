import { describe, expect, it } from 'vitest';
import {
  collectMissing,
  compileTemplate,
  detectSyntaxMode,
  detectVariables,
  renderCompiledSegments,
  renderTemplate,
} from './template';

describe('template.ts', () => {
  describe('variable detection', () => {
    it('detects unique Jinja2 variables in order of first appearance', () => {
      const vars = detectVariables('Hello {{ name }}, welcome to {{ app }}! Again, {{name}}.');
      expect(vars).toEqual(['name', 'app']);
    });

    it('detects Python {var} placeholders and ignores escaped braces', () => {
      const vars = detectVariables('Literal {{braces}} for {user} in {env}', 'python');
      expect(vars).toEqual(['user', 'env']);
    });

    it('detects variables used in conditionals and keeps external dotted paths whole', () => {
      const vars = detectVariables('{% if include_notes %}Note: {{ user.name }}{% endif %}');
      expect(vars).toEqual(['include_notes', 'user.name']);
    });
  });

  describe('loop-bound names', () => {
    it('excludes loop-bound variable names from detected variables', () => {
      const tpl = 'Tasks for {{ owner }}:\n{% for item in items %}- {{ item }}\n{% endfor %}';
      expect(detectVariables(tpl)).toEqual(['owner', 'items']);
    });

    it('handles nested loops and dotted access on loop-bound names', () => {
      const tpl =
        '{% for group in groups %}{{ group.title }}: {% for member in group.members %}{{ member }} {% endfor %}{% endfor %}{{ footer }}';
      expect(detectVariables(tpl)).toEqual(['groups', 'footer']);
    });
  });

  describe('rendering', () => {
    it('renders Jinja2 variables and keeps missing placeholders intact', () => {
      const out = renderTemplate('Hello {{ name }}, your role is {{ role }}.', {
        name: 'Ada',
      });
      expect(out).toBe('Hello Ada, your role is {{ role }}.');
    });

    it('renders for loops with arrays and comma/newline strings', () => {
      const tpl = '{% for item in items %}[{{ item }}]{% endfor %}';
      expect(renderTemplate(tpl, { items: ['a', 'b', 'c'] })).toBe('[a][b][c]');
      expect(renderTemplate(tpl, { items: 'alpha, beta' })).toBe('[alpha][beta]');
      expect(renderTemplate(tpl, { items: 'one\ntwo' })).toBe('[one][two]');
    });

    it('renders if/else blocks based on truthiness', () => {
      const tpl = '{% if urgent %}URGENT: {% else %}Normal: {% endif %}{{ subject }}';
      expect(renderTemplate(tpl, { urgent: 'yes', subject: 'Deploy' })).toBe('URGENT: Deploy');
      expect(renderTemplate(tpl, { urgent: '', subject: 'Deploy' })).toBe('Normal: Deploy');
    });

    it('prevents code execution and prototype property access', () => {
      const invalidExpr = compileTemplate('{{ alert(1) }}');
      expect(invalidExpr.ok).toBe(false);

      const protoOut = renderTemplate('{{ user.__proto__ }}', { user: { name: 'Ada' } });
      expect(protoOut).toBe('{{ user.__proto__ }}');
    });
  });

  describe('error line numbers', () => {
    it('reports exact 1-based line number for unclosed variable expression', () => {
      const result = compileTemplate('Line 1\nLine 2\nHello {{ name');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.line).toBe(3);
        expect(result.error.message).toMatch(/Unclosed/i);
      }
    });

    it('reports exact line number for unclosed for block', () => {
      const result = compileTemplate('Intro\n{% for x in items %}\n- {{ x }}');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.line).toBe(2);
        expect(result.error.message).toMatch(/endfor/i);
      }
    });

    it('reports exact line number for unexpected endfor', () => {
      const result = compileTemplate('Line 1\nLine 2\nLine 3\n{% endfor %}');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.line).toBe(4);
      }
    });

    it('reports exact line number for Python unclosed brace', () => {
      const result = compileTemplate('Hello {name}\nLine 2 {broken', 'python');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.line).toBe(2);
      }
    });
  });

  describe('dotted paths (form values are flat strings)', () => {
    it('fills an external dotted path from the flat key the form stores', () => {
      expect(renderTemplate('Hi {{ user.name }}', { 'user.name': 'Ann' })).toBe('Hi Ann');
    });

    it('still resolves nested objects for programmatic callers', () => {
      expect(renderTemplate('Hi {{ user.name }}', { user: { name: 'Ann' } })).toBe('Hi Ann');
    });

    it('keeps the placeholder visible when the path cannot be resolved', () => {
      expect(renderTemplate('Hi {{ user.name }}', { user: 'Ann' })).toBe('Hi {{ user.name }}');
    });

    it('uses flat dotted keys for conditions and iterables too', () => {
      const tpl = '{% if opts.verbose %}V{% endif %}{% for f in cfg.files %}[{{ f }}]{% endfor %}';
      expect(renderTemplate(tpl, { 'opts.verbose': 'true', 'cfg.files': 'a,b' })).toBe('V[a][b]');
    });

    it('marks attribute access on plain-string loop items as missing instead of rendering nothing', () => {
      const compiled = compileTemplate('{% for f in files %}[{{ f.name }}]{% endfor %}');
      expect(compiled.ok).toBe(true);
      if (!compiled.ok) return;
      const segments = renderCompiledSegments(compiled, { files: 'a,b' });
      expect(segments.map((s) => s.text).join('')).toBe('[{{ f.name }}][{{ f.name }}]');
      expect(collectMissing(segments)).toEqual(['f.name']);
    });

    it('rejects prototype keys in flat dotted lookups', () => {
      expect(renderTemplate('{{ a.__proto__ }}', { 'a.__proto__': 'x' })).toBe('{{ a.__proto__ }}');
    });
  });

  describe('stray closing delimiters (Jinja2 treats them as text)', () => {
    it('accepts JSON containing "}}" in a Jinja2 template', () => {
      const tpl = 'Return {"a": {"b": 1}} for {{ x }}';
      const result = compileTemplate(tpl);
      expect(result.ok).toBe(true);
      expect(renderTemplate(tpl, { x: 'me' })).toBe('Return {"a": {"b": 1}} for me');
    });

    it('accepts a stray "%}" as text', () => {
      expect(renderTemplate('100%} done {{ x }}', { x: '!' })).toBe('100%} done !');
    });

    it('still reports a genuinely unclosed "{{"', () => {
      expect(compileTemplate('{"a": 1} {{ x').ok).toBe(false);
    });
  });

  describe('variable roles', () => {
    it('classifies variables as value, iterable or condition', () => {
      const result = compileTemplate(
        '{% if urgent %}!{% endif %}{% for t in tasks %}{{ t }}{% endfor %}{{ owner }}{% if owner %}{% endif %}'
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.variableRoles).toEqual({ urgent: 'condition', tasks: 'iterable', owner: 'value' });
    });

    it('never reports a condition-only variable as missing', () => {
      const result = compileTemplate('{% if notes %}Notes{% endif %}Done');
      if (!result.ok) throw new Error('expected ok');
      expect(collectMissing(renderCompiledSegments(result, {}))).toEqual([]);
    });
  });

  describe('detectSyntaxMode', () => {
    it('detects Jinja2 and Python placeholders', () => {
      expect(detectSyntaxMode('Hello {{ name }}')).toBe('jinja2');
      expect(detectSyntaxMode('Hello {name} from {place}')).toBe('python');
    });

    it('detects Jinja2 from block tags even without {{ }} variables', () => {
      expect(detectSyntaxMode('{% for f in files %}{{ f.path }}{% endfor %}')).toBe('jinja2');
      expect(detectSyntaxMode('{% if x %}yes{% endif %}')).toBe('jinja2');
    });

    it('detects Python when {{ }} is used to escape JSON braces', () => {
      expect(detectSyntaxMode('Reply as {{"answer": "..."}} about {topic}')).toBe('python');
    });

    it('returns null for ambiguous templates instead of guessing', () => {
      expect(detectSyntaxMode('Emit {{name}} literally. Topic: {topic}')).toBeNull();
    });

    it('returns null when there are no placeholders', () => {
      expect(detectSyntaxMode('Plain text with {"json": true}')).toBeNull();
    });
  });

  describe('detectSyntaxMode with Jinja2 the parser cannot compile', () => {
    it('keeps a Jinja2 file in Jinja2 mode even when a stray {x} compiles as Python', () => {
      expect(detectSyntaxMode('{{ name | wordcount }} costs ${price}')).toBe('jinja2');
      expect(detectSyntaxMode('{% macro row() %}x{% endmacro %} in {lang}')).toBe('jinja2');
    });
  });

  describe('filters', () => {
    it('applies allowlisted filters in order', () => {
      expect(renderTemplate('{{ name | trim | title }}!', { name: '  ann lee ' })).toBe('Ann Lee!');
      expect(renderTemplate('{{ name|upper }}', { name: 'ann' })).toBe('ANN');
    });

    it('fills blank values with default and renders default("") as nothing', () => {
      expect(renderTemplate('[{{ x | default("n/a") }}]', { x: '' })).toBe('[n/a]');
      const result = compileTemplate('[{{ x | d("") }}]');
      if (!result.ok) throw new Error('expected ok');
      const segments = renderCompiledSegments(result, {});
      expect(segments.map((s) => s.text).join('')).toBe('[]');
      expect(collectMissing(segments)).toEqual([]);
    });

    it('keeps a blank value missing when no default is given', () => {
      expect(renderTemplate('[{{ x | upper }}]', {})).toBe('[{{ x | upper }}]');
    });

    it('joins list input and offers a list field for joined variables', () => {
      expect(renderTemplate('{{ tags | join(", ") }}', { tags: 'a\nb\nc' })).toBe('a, b, c');
      const result = compileTemplate('{{ tags | join(", ") }}');
      expect(result.ok && result.variableRoles).toEqual({ tags: 'iterable' });
    });

    it('names unsupported filters in the error', () => {
      const result = compileTemplate('{{ x | wordcount }}');
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.message).toMatch(/Filter "wordcount" is not supported/);
    });
  });

  describe('elif and whitespace control', () => {
    it('picks the first true branch of an if/elif/else chain', () => {
      const tpl = '{% if a %}A{% elif b %}B{% elif not c %}C{% else %}D{% endif %}';
      expect(renderTemplate(tpl, { a: 'y', b: 'y' })).toBe('A');
      expect(renderTemplate(tpl, { b: 'y' })).toBe('B');
      expect(renderTemplate(tpl, {})).toBe('C');
      expect(renderTemplate(tpl, { c: 'y' })).toBe('D');
      expect(detectVariables('{% if a %}{{ x }}{% elif b %}{{ y }}{% endif %}')).toEqual(['a', 'x', 'b', 'y']);
    });

    it('rejects a stray elif and an unclosed chain', () => {
      expect(compileTemplate('{% elif b %}').ok).toBe(false);
      const result = compileTemplate('{% if a %}A{% elif b %}B');
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.message).toMatch(/missing "{% endif %}"/);
    });

    it('strips whitespace next to - markers like Jinja2', () => {
      expect(renderTemplate('A\n  {%- if x -%}\n  yes\n  {%- endif %}\nB', { x: '1' })).toBe('Ayes\nB');
      expect(renderTemplate('A   {{- x -}}   B', { x: 'X' })).toBe('AXB');
      expect(renderTemplate('A {#- note -#} B', {})).toBe('AB');
    });
  });

  describe('large templates', () => {
    it('reports error positions deep in a long template, in linear time', () => {
      const lines = Array.from({ length: 20000 }, (_, i) => `line ${i} {{ v${i % 50} }}`);
      lines[15000] = 'broken {{ here';
      const started = performance.now();
      const result = compileTemplate(lines.join('\n'));
      const elapsed = performance.now() - started;
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatchObject({ line: 15001, column: 8 });
      // Was ~14 s when every node rescanned the source; generous bound for slow CI
      expect(elapsed).toBeLessThan(1000);
    });
  });

  describe('names and preview layout', () => {
    it('fills variables named like Object.prototype members', () => {
      expect(renderTemplate('{constructor} {prototype}', { constructor: 'A', prototype: 'B' }, 'python')).toBe('A B');
      expect(renderTemplate('{{ user.constructor }}', { user: { name: 'Ada' } })).toBe('{{ user.constructor }}');
    });

    it('lays out a filled value as a block only when it spans lines', () => {
      const result = compileTemplate('Review the {{ text }} now');
      if (!result.ok) throw new Error('expected ok');
      const filled = (value: string) => renderCompiledSegments(result, { text: value }).find((s) => s.type === 'filled');
      expect(filled('short phrase')?.multiline).toBe(false);
      expect(filled('line 1\nline 2')?.multiline).toBe(true);
    });
  });
});
