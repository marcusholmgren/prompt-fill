import 'fake-indexeddb/auto';
import { fireEvent, render, screen } from '@testing-library/svelte';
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
});
