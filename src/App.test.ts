import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import App from './App.svelte';
import { STORAGE_KEY } from './lib/promptEngine';

function seedWorkspace(state: Record<string, unknown>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

describe('App', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('starts even when saved values are corrupted (non-string)', () => {
    seedWorkspace({ template: 'Hi {{ role }}', syntaxMode: 'jinja2', values: { role: 5 } });
    render(App);
    expect(screen.getByLabelText(/prompt template editor/i)).toBeInTheDocument();
  });

  it('disables Copy while the template has a syntax error', async () => {
    seedWorkspace({ template: 'Hi {{ name }}', syntaxMode: 'jinja2', values: {} });
    render(App);
    const copyButtons = () => screen.getAllByRole('button', { name: /copy/i });
    expect(copyButtons().every((b) => !(b as HTMLButtonElement).disabled)).toBe(true);

    const editor = screen.getByLabelText(/prompt template editor/i);
    await fireEvent.input(editor, { target: { value: 'Hi {{ name' } });
    expect(copyButtons().every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  });

  it('counts unresolved dotted placeholders as missing even when the root is filled', () => {
    seedWorkspace({ template: 'Hi {{ user.name }}', syntaxMode: 'jinja2', values: { user: 'Ann' } });
    render(App);
    expect(screen.getByText(/1 placeholder is still unresolved/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/user\.name/)).toBeInTheDocument();
  });

  it('adopts workspace changes saved by another tab', () => {
    seedWorkspace({ template: 'Original', syntaxMode: 'jinja2', values: {} });
    render(App);
    const editor = screen.getByLabelText(/prompt template editor/i) as HTMLTextAreaElement;
    expect(editor.value).toBe('Original');

    const newValue = JSON.stringify({ template: 'From other tab', syntaxMode: 'jinja2', values: {} });
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue }));
    flushSync();
    expect(editor.value).toBe('From other tab');
  });

  describe('replacing the template', () => {
    const editor = () => screen.getByLabelText(/prompt template editor/i) as HTMLTextAreaElement;

    async function insertFirstExample() {
      await fireEvent.click(screen.getByRole('button', { name: /syntax guide/i }));
      await fireEvent.click(screen.getAllByRole('button', { name: /insert into editor/i })[0]);
    }

    it('lets an inserted example be undone, restoring template, mode and values', async () => {
      seedWorkspace({ template: 'My work {{ who }}', syntaxMode: 'jinja2', values: { who: 'me' } });
      render(App);

      await insertFirstExample();
      expect(editor().value).toMatch(/^Summarize the following article/);
      expect(screen.queryByLabelText(/^who/)).not.toBeInTheDocument();

      await fireEvent.click(screen.getByRole('button', { name: /^undo$/i }));
      expect(editor().value).toBe('My work {{ who }}');
      expect((screen.getByLabelText(/^who/) as HTMLInputElement).value).toBe('me');
      expect(screen.getByRole('button', { name: /jinja2/i })).toHaveAttribute('aria-pressed', 'true');
    });

    it('does not undo over edits made after the replacement', async () => {
      seedWorkspace({ template: 'My work', syntaxMode: 'jinja2', values: {} });
      render(App);

      await insertFirstExample();
      await fireEvent.input(editor(), { target: { value: 'Edited after insert' } });
      await fireEvent.click(screen.getByRole('button', { name: /^undo$/i }));
      expect(editor().value).toBe('Edited after insert');
    });

    it('loads a dropped file, keeping values for variables it shares', async () => {
      seedWorkspace({ template: '{{ role }} {{ old }}', syntaxMode: 'jinja2', values: { role: 'Editor', old: 'x' } });
      const { container } = render(App);

      const input = container.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['Act as {{ role }} on {{ topic }}'], 'review.md', { type: 'text/markdown' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      await fireEvent.change(input);

      await waitFor(() => expect(editor().value).toBe('Act as {{ role }} on {{ topic }}'));
      expect((screen.getByLabelText(/^role/) as HTMLInputElement).value).toBe('Editor');
      expect(screen.queryByLabelText(/^old/)).not.toBeInTheDocument();
      const notifications = screen.getByRole('region', { name: /notifications/i });
      expect(within(notifications).getByText(/loaded "review\.md"/i)).toBeInTheDocument();
    });
  });
});
