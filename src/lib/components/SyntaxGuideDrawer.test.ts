import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { compileTemplate } from '../template';
import SyntaxGuideDrawer from './SyntaxGuideDrawer.svelte';

describe('SyntaxGuideDrawer', () => {
  it('renders comparison table, smart form field rules, and both starter snippets', () => {
    render(SyntaxGuideDrawer, {
      props: {
        open: true,
        onClose: vi.fn(),
        onInsertSnippet: vi.fn(),
      },
    });

    expect(screen.getByRole('heading', { name: 'Syntax Cheat Sheet' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Syntax Comparison' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Smart Form Field Rules' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Try an Example' })).toBeInTheDocument();

    expect(screen.getByText(/Deduplication:/i)).toBeInTheDocument();
    expect(screen.getByText(/Auto Multi-Line Inputs:/i)).toBeInTheDocument();
    expect(screen.getByText(/Preserved Values:/i)).toBeInTheDocument();

    expect(screen.getByText(/Example A · Concise Summarizer/i)).toBeInTheDocument();
    expect(screen.getByText(/Example B · Structured JSON Extractor/i)).toBeInTheDocument();
  });

  it('inserts Example A with python mode and closes the drawer', async () => {
    const onClose = vi.fn();
    const onInsertSnippet = vi.fn();

    render(SyntaxGuideDrawer, {
      props: {
        open: true,
        onClose,
        onInsertSnippet,
      },
    });

    const insertButtons = screen.getAllByRole('button', { name: /Insert into Editor/i });
    expect(insertButtons).toHaveLength(2);

    await fireEvent.click(insertButtons[0]);

    expect(onInsertSnippet).toHaveBeenCalledTimes(1);
    const [template, mode] = onInsertSnippet.mock.calls[0];
    expect(mode).toBe('python');
    expect(template).toContain('{target_audience}');
    expect(template).toContain('{article_content}');
    expect(onClose).toHaveBeenCalledTimes(1);

    const compiled = compileTemplate(template, mode);
    expect(compiled.ok).toBe(true);
    if (compiled.ok) {
      expect(compiled.variables).toEqual(['target_audience', 'tone', 'max_bullets', 'article_content']);
    }
  });

  it('inserts Example B with jinja2 mode and compiles cleanly without JSON brace collisions', async () => {
    const onClose = vi.fn();
    const onInsertSnippet = vi.fn();

    render(SyntaxGuideDrawer, {
      props: {
        open: true,
        onClose,
        onInsertSnippet,
      },
    });

    const insertButtons = screen.getAllByRole('button', { name: /Insert into Editor/i });
    await fireEvent.click(insertButtons[1]);

    expect(onInsertSnippet).toHaveBeenCalledTimes(1);
    const [template, mode] = onInsertSnippet.mock.calls[0];
    expect(mode).toBe('jinja2');
    expect(template).toContain('{{source_text}}');
    expect(template).toContain('{{entity_category}}');
    expect(onClose).toHaveBeenCalledTimes(1);

    const compiled = compileTemplate(template, mode);
    expect(compiled.ok).toBe(true);
    if (compiled.ok) {
      expect(compiled.variables).toEqual(['source_text', 'entity_category']);
    }
  });

  it('closes via close button', async () => {
    const onClose = vi.fn();
    render(SyntaxGuideDrawer, {
      props: {
        open: true,
        onClose,
        onInsertSnippet: vi.fn(),
      },
    });

    const closeBtn = screen.getByRole('button', { name: 'Close Syntax Guide' });
    await fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
