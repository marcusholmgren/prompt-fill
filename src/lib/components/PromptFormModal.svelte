<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { MAX_TITLE_LENGTH, normalizeTags, validatePromptInput, type PromptRecord } from '../db';
  import { compileTemplate, detectSyntaxMode, type SyntaxMode } from '../template';

  export interface PromptFormData {
    title: string;
    body: string;
    tags: string[];
    syntaxMode: SyntaxMode;
  }

  interface Props {
    open: boolean;
    mode: 'create' | 'edit';
    initialPrompt?: PromptRecord | null;
    initialBody?: string;
    initialTitle?: string;
    /** Syntax of `initialBody` when known (e.g. the workspace's current mode). */
    initialSyntaxMode?: SyntaxMode | null;
    /** Fallback when the syntax cannot be detected from the body. */
    defaultSyntaxMode?: SyntaxMode;
    onSave: (data: PromptFormData) => void | Promise<void>;
    onCancel: () => void;
  }

  let {
    open,
    mode,
    initialPrompt = null,
    initialBody = '',
    initialTitle = '',
    initialSyntaxMode = null,
    defaultSyntaxMode = 'jinja2',
    onSave,
    onCancel,
  }: Props = $props();

  let dialogEl: HTMLDialogElement | undefined;
  let title = $state('');
  let tagsText = $state('');
  let body = $state('');
  let validationError = $state<string | null>(null);
  let saving = $state(false);
  const SYNTAX_OPTIONS: Array<[SyntaxMode, string]> = [
    ['jinja2', 'Jinja2 {{var}}'],
    ['python', 'Python {var}'],
  ];

  /** null = auto-detect from the body */
  let chosenMode = $state<SyntaxMode | null>(null);

  const headingId = `prompt-form-title-${Math.random().toString(36).slice(2, 8)}`;
  const titleInputId = `prompt-title-input-${Math.random().toString(36).slice(2, 8)}`;
  const tagsInputId = `prompt-tags-input-${Math.random().toString(36).slice(2, 8)}`;
  const bodyInputId = `prompt-body-input-${Math.random().toString(36).slice(2, 8)}`;

  let parsedTags = $derived(normalizeTags(tagsText.split(',')));
  let detectedMode = $derived(chosenMode ?? detectSyntaxMode(body) ?? defaultSyntaxMode);
  let compileStatus = $derived(
    body.trim().length > 0 ? compileTemplate(body, detectedMode) : null
  );

  function resetForm() {
    if (mode === 'edit' && initialPrompt) {
      title = initialPrompt.title;
      tagsText = initialPrompt.tags.join(', ');
      body = initialPrompt.body;
      chosenMode = initialPrompt.syntaxMode;
    } else {
      title = initialTitle;
      tagsText = '';
      body = initialBody;
      chosenMode = initialSyntaxMode;
    }
    validationError = null;
    saving = false;
  }

  // Fill the form once per opening. The initial* props are read untracked: if they
  // change while the dialog is open (e.g. another tab updates the workspace), the
  // user's in-progress edits must not be overwritten.
  let wasOpen = false;
  $effect(() => {
    if (!dialogEl) return;
    if (open) {
      if (!wasOpen) {
        wasOpen = true;
        untrack(resetForm);
      }
      if (!dialogEl.open) {
        dialogEl.showModal();
      }
    } else {
      wasOpen = false;
      if (dialogEl.open) dialogEl.close();
    }
  });

  function handleClose() {
    if (dialogEl) {
      dialogEl.returnValue = '';
    }
    if (open) {
      onCancel();
    }
  }

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    const err = validatePromptInput({ title, body });
    if (err) {
      validationError = err;
      return;
    }
    validationError = null;
    saving = true;
    try {
      await onSave({
        title: title.trim(),
        body,
        tags: parsedTags,
        syntaxMode: detectedMode,
      });
    } catch (errObj) {
      validationError = errObj instanceof Error ? errObj.message : 'Failed to save prompt.';
    } finally {
      saving = false;
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  aria-labelledby={headingId}
  onclose={handleClose}
  class="m-auto p-0 bg-transparent border-0 max-w-xl w-[calc(100%-2rem)] rounded-xl shadow-xl backdrop:bg-on-surface/35 backdrop:backdrop-blur-[2px]"
>
  <form
    onsubmit={handleSubmit}
    class="bg-surface-container-lowest rounded-xl p-6 flex flex-col gap-5 text-on-surface"
    novalidate
  >
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2.5">
        <Icon name={mode === 'edit' ? 'edit_note' : 'bookmark_add'} class="text-[20px] text-primary" />
        <h1 id={headingId} class="text-headline-md font-semibold text-on-surface m-0">
          {mode === 'edit' ? 'Edit Prompt' : 'Save Template to IndexedDB'}
        </h1>
      </div>
      <button
        type="button"
        onclick={onCancel}
        aria-label="Close modal"
        class="text-secondary hover:text-on-surface p-1 rounded-md hover:bg-surface-container-low cursor-pointer"
      >
        <Icon name="close" class="text-[20px]" />
      </button>
    </div>

    {#if validationError}
      <div
        role="alert"
        class="px-3 py-2 rounded-lg bg-error-container text-on-error-container text-body-sm flex items-center gap-2"
      >
        <Icon name="error" class="text-[16px] shrink-0" />
        <span>{validationError}</span>
      </div>
    {/if}

    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between">
          <label for={titleInputId} class="text-label-md font-medium text-on-surface">
            Template Title <span class="text-error">*</span>
          </label>
          <span
            class="font-mono text-code-sm {title.trim().length > MAX_TITLE_LENGTH
              ? 'text-error font-semibold'
              : 'text-secondary'}"
          >
            {title.trim().length}/{MAX_TITLE_LENGTH}
          </span>
        </div>
        <!-- svelte-ignore a11y_autofocus -->
        <input
          id={titleInputId}
          type="text"
          bind:value={title}
          maxlength={MAX_TITLE_LENGTH}
          required
          autofocus
          placeholder="e.g., Kubernetes Manifest Reviewer"
          class="bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-body-md text-on-surface focus:bg-surface-container-lowest focus:border-primary-container"
        />
      </div>

      <div class="flex flex-col gap-1">
        <label for={tagsInputId} class="text-label-md font-medium text-on-surface">
          Tags <span class="text-secondary font-normal">(comma-separated)</span>
        </label>
        <input
          id={tagsInputId}
          type="text"
          bind:value={tagsText}
          placeholder="e.g., security, code-review, typescript"
          class="bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 text-body-md text-on-surface focus:bg-surface-container-lowest focus:border-primary-container"
        />
        {#if parsedTags.length > 0}
          <div class="flex flex-wrap gap-1.5 pt-1">
            {#each parsedTags as tag (tag)}
              <span class="font-mono text-code-sm bg-surface-container text-on-surface-variant px-2 py-0.5 rounded-full">
                #{tag}
              </span>
            {/each}
          </div>
        {/if}
      </div>

      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <label for={bodyInputId} class="text-label-md font-medium text-on-surface">
            Prompt Body <span class="text-error">*</span>
          </label>
          {#if compileStatus && !compileStatus.ok}
            <span
              class="inline-flex items-center gap-1 font-mono text-code-sm bg-tertiary-fixed text-on-tertiary-fixed px-2 py-0.5 rounded"
              role="status"
            >
              <Icon name="warning" class="text-[13px]" />
              <span>Line {compileStatus.error.line}: {compileStatus.error.message} (can still save)</span>
            </span>
          {:else if compileStatus && compileStatus.ok}
            <span class="font-mono text-code-sm text-secondary">
              {compileStatus.variables.length} {compileStatus.variables.length === 1 ? 'variable' : 'variables'} · {detectedMode === 'jinja2' ? 'Jinja2' : 'Python'}
            </span>
          {/if}
        </div>
        <div class="flex items-center gap-2 font-mono text-code-sm text-secondary" role="group" aria-label="Template syntax">
          <span>Syntax:</span>
          {#each SYNTAX_OPTIONS as [value, label] (value)}
            <button
              type="button"
              aria-pressed={detectedMode === value}
              onclick={() => (chosenMode = value)}
              class="px-2 py-0.5 rounded transition-colors cursor-pointer {detectedMode === value
                ? 'bg-primary-fixed text-primary font-semibold'
                : 'hover:bg-surface-container-low'}"
            >
              {label}
            </button>
          {/each}
          {#if chosenMode === null}
            <span class="text-outline">(auto-detected)</span>
          {/if}
        </div>
        <textarea
          id={bodyInputId}
          bind:value={body}
          required
          rows={6}
          spellcheck={false}
          placeholder={'Review this {{resource_type}} manifest for {{cluster_env}}...'}
          class="bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2 font-mono text-code-md text-on-surface focus:bg-surface-container-lowest focus:border-primary-container resize-y"
        ></textarea>
      </div>
    </div>

    <div class="flex items-center justify-end gap-2 pt-1">
      <button
        type="button"
        disabled={saving}
        onclick={onCancel}
        class="text-label-md font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={saving}
        class="text-label-md font-medium bg-primary-container hover:bg-primary text-on-primary px-4 py-2 rounded-lg shadow-sm transition-colors cursor-pointer disabled:opacity-50"
      >
        {saving ? 'Saving...' : mode === 'edit' ? 'Save Changes' : 'Save to IndexedDB'}
      </button>
    </div>
  </form>
</dialog>
