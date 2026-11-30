import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import VariablesPanel from './VariablesPanel.svelte';

describe('VariablesPanel', () => {
  it('renders a visibly labeled input for each detected variable and emits updates', async () => {
    const onUpdateValue = vi.fn();
    render(VariablesPanel, {
      props: {
        variables: ['name', 'code_snippet'],
        values: { name: '' },
        onUpdateValue,
        onReset: vi.fn(),
        onUndoReset: vi.fn(),
        canUndoReset: false,
      },
    });

    const nameInput = screen.getByLabelText(/name/i) as HTMLInputElement;
    expect(nameInput).toBeInTheDocument();
    expect(nameInput.tagName).toBe('INPUT');

    const snippetInput = screen.getByLabelText(/code_snippet/i) as HTMLTextAreaElement;
    expect(snippetInput).toBeInTheDocument();
    expect(snippetInput.tagName).toBe('TEXTAREA');

    await fireEvent.input(nameInput, { target: { value: 'Grace' } });
    expect(onUpdateValue).toHaveBeenCalledWith('name', 'Grace');
  });

  it('preserves values for variables that remain when the variable list changes', async () => {
    const { rerender } = render(VariablesPanel, {
      props: {
        variables: ['name', 'role'],
        values: { name: 'Ada', role: 'Engineer' },
        onUpdateValue: vi.fn(),
        onReset: vi.fn(),
        onUndoReset: vi.fn(),
        canUndoReset: false,
      },
    });

    expect((screen.getByLabelText(/name/i) as HTMLInputElement).value).toBe('Ada');

    await rerender({
      variables: ['name', 'language'],
      values: { name: 'Ada', role: 'Engineer' },
      onUpdateValue: vi.fn(),
      onReset: vi.fn(),
      onUndoReset: vi.fn(),
      canUndoReset: false,
    });

    expect((screen.getByLabelText(/name/i) as HTMLInputElement).value).toBe('Ada');
    expect(screen.getByLabelText(/language/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/role/i)).not.toBeInTheDocument();
  });

  it('shows empty state when no variables are detected', () => {
    render(VariablesPanel, {
      props: {
        variables: [],
        values: {},
        onUpdateValue: vi.fn(),
        onReset: vi.fn(),
        onUndoReset: vi.fn(),
        canUndoReset: false,
      },
    });

    expect(screen.getByText(/No variables detected/i)).toBeInTheDocument();
  });

  it('renders condition-only variables as checkboxes that are never "Missing"', async () => {
    const onUpdateValue = vi.fn();
    render(VariablesPanel, {
      props: {
        variables: ['include_tests', 'items'],
        variableRoles: { include_tests: 'condition', items: 'iterable' },
        values: {},
        onUpdateValue,
        onReset: vi.fn(),
        onUndoReset: vi.fn(),
        canUndoReset: false,
      },
    });

    const checkbox = screen.getByLabelText(/include_tests/i) as HTMLInputElement;
    expect(checkbox.type).toBe('checkbox');
    expect(screen.getAllByText('Missing')).toHaveLength(1); // only `items`

    await fireEvent.click(checkbox);
    expect(onUpdateValue).toHaveBeenCalledWith('include_tests', 'true');

    const list = screen.getByLabelText(/items/i);
    expect(list.tagName).toBe('TEXTAREA');
  });
});

