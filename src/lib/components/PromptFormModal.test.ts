import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PromptFormModal from './PromptFormModal.svelte';

describe('PromptFormModal', () => {
  const baseProps = { mode: 'create' as const, onSave: vi.fn(), onCancel: vi.fn() };

  it('keeps in-progress edits when the initial props change while open', async () => {
    const user = userEvent.setup();
    const { rerender } = render(PromptFormModal, {
      props: { ...baseProps, open: true, initialTitle: 'first', initialBody: 'Body {{ a }}' },
    });

    const title = screen.getByLabelText(/title/i) as HTMLInputElement;
    expect(title.value).toBe('first');
    await user.clear(title);
    await user.type(title, 'My edited title');

    // e.g. another tab updated the workspace template underneath the open dialog
    await rerender({ ...baseProps, open: true, initialTitle: 'other', initialBody: 'Other {{ b }}' });
    expect(title.value).toBe('My edited title');
  });

  it('refills the form from the initial props each time it opens', async () => {
    const { rerender } = render(PromptFormModal, {
      props: { ...baseProps, open: true, initialTitle: 'first', initialBody: 'Body' },
    });
    await rerender({ ...baseProps, open: false, initialTitle: 'second', initialBody: 'Body 2' });
    await rerender({ ...baseProps, open: true, initialTitle: 'second', initialBody: 'Body 2' });
    expect((screen.getByLabelText(/title/i) as HTMLInputElement).value).toBe('second');
  });
});
