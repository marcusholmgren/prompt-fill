import { describe, expect, it } from 'vitest';
import { compileTemplate, detectVariables, renderTemplate } from './template';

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

    it('detects variables used in conditionals and dotted paths by root name', () => {
      const vars = detectVariables('{% if include_notes %}Note: {{ user.name }}{% endif %}');
      expect(vars).toEqual(['include_notes', 'user']);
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
});
