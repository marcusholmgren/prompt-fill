import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PromptRecord } from '../db';
import { libraryStore } from '../stores/library.svelte';
import PromptLibrary from './PromptLibrary.svelte';

function record(id: string, title: string, tags: string[]): PromptRecord {
  return {
    id,
    title,
    body: `Body {{ x }}`,
    tags,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    isExample: false,
    syntaxMode: 'jinja2',
  };
}

describe('PromptLibrary tag filter', () => {
  beforeEach(() => {
    libraryStore.initialized = true;
    libraryStore.loading = false;
    libraryStore.prompts = [record('a', 'Alpha', ['sql']), record('b', 'Beta', ['docs'])];
  });

  it('reflects tag edits immediately while a tag filter is active', async () => {
    const user = userEvent.setup();
    render(PromptLibrary, { props: { includeMarkdownMetadata: true, onOpenInWorkspace: vi.fn() } });

    const tagGroup = screen.getByRole('group', { name: /filter by tag/i });
    await user.click(within(tagGroup).getByRole('button', { name: '#sql' }));
    expect(screen.getByRole('heading', { name: 'Alpha' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Beta' })).not.toBeInTheDocument();

    // Simulate an edit that moves the tag (same list length, as libraryStore.update does)
    libraryStore.prompts = [record('b', 'Beta', ['docs', 'sql']), record('a', 'Alpha', ['other'])];

    expect(await screen.findByRole('heading', { name: 'Beta' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Alpha' })).not.toBeInTheDocument();
  });
});
