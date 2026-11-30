import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PromptRecord } from './db';
import { buildMarkdownContent, triggerBlobDownload } from './downloads';

const base: PromptRecord = {
  id: '1',
  title: 'Plain',
  body: 'Hi {{ name }}',
  tags: [],
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
  isExample: false,
  syntaxMode: 'jinja2',
};

describe('downloads', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('escapes backslashes and quotes in YAML front matter', () => {
    const md = buildMarkdownContent({ ...base, title: 'C:\\temp "draft"', tags: ['a"b'] });
    expect(md).toContain('title: "C:\\\\temp \\"draft\\""');
    expect(md).toContain('tags: ["a\\"b"]');
  });

  it('uses the stored syntax mode rather than re-detecting', () => {
    const md = buildMarkdownContent({ ...base, body: 'Hi {name}', syntaxMode: 'python' });
    expect(md).toContain('syntax: python');
    expect(md).toContain('variables: ["name"]');
  });

  it('defers revoking the object URL until after the download starts', () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:x', revokeObjectURL: revoke });
    HTMLAnchorElement.prototype.click = vi.fn();

    triggerBlobDownload('a.txt', 'hi', 'text/plain');
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });
});
