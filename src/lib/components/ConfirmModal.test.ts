import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ConfirmModal from './ConfirmModal.svelte';

describe('ConfirmModal (Delete Confirmation)', () => {
  it('requires typing DELETE before enabling the destructive confirm button', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(ConfirmModal, {
      props: {
        open: true,
        title: 'Delete all 3 prompts?',
        message: 'This will remove 3 prompts permanently.',
        confirmLabel: 'Delete All Prompts',
        destructive: true,
        requireConfirmText: 'DELETE',
        onConfirm,
        onCancel,
      },
    });

    expect(screen.getByText('Delete all 3 prompts?')).toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', { name: 'Delete All Prompts' });
    expect(confirmBtn).toBeDisabled();

    const input = screen.getByLabelText(/Type DELETE to confirm/i);
    await fireEvent.input(input, { target: { value: 'delete' } });
    expect(confirmBtn).toBeDisabled();

    await fireEvent.input(input, { target: { value: 'DELETE' } });
    expect(confirmBtn).toBeEnabled();

    await fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('calls onCancel when Cancel button is clicked or dialog closes', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(ConfirmModal, {
      props: {
        open: true,
        title: 'Delete "SQL Query Optimizer"?',
        message: 'Cannot be undone.',
        confirmLabel: 'Delete Prompt',
        destructive: true,
        onConfirm,
        onCancel,
      },
    });

    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    await fireEvent.click(cancelBtn);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
