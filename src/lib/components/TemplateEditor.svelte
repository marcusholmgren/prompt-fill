<script lang="ts">
  import Icon from './Icon.svelte';
  import { onDestroy } from 'svelte';
  import { isSupportedTemplateFile, type SyntaxMode } from '../workspaceState';
  import type { EditorSegment, TemplateError } from '../template';

  interface Props {
    template: string;
    syntaxMode: SyntaxMode;
    segments: EditorSegment[];
    variableCount: number;
    activeFileName: string | null;
    syntaxError: TemplateError | null;
    /** True when the last localStorage write failed. */
    saveFailed?: boolean;
    onLoadFile: (content: string, fileName: string) => void;
    onClearFileBadge: () => void;
    onSaveToLibrary: () => void;
  }

  let {
    template = $bindable(),
    syntaxMode,
    segments,
    variableCount,
    activeFileName,
    syntaxError,
    saveFailed = false,
    onLoadFile,
    onClearFileBadge,
    onSaveToLibrary,
  }: Props = $props();

  let isDragging = $state(false);
  let dragCounter = 0;
  let fileError = $state<string | null>(null);
  let errorFocused = false;
  let errorTimer: ReturnType<typeof setTimeout> | undefined;
  let fileInputEl: HTMLInputElement | undefined;

  let lineNumbers = $derived.by(() => {
    const count = Math.max(1, template.split('\n').length);
    return Array.from({ length: count }, (_, i) => ({
      index: i + 1,
      label: String(i + 1).padStart(2, '0'),
    }));
  });

  onDestroy(() => {
    if (errorTimer) clearTimeout(errorTimer);
  });

  function scheduleErrorDismiss() {
    if (errorTimer) clearTimeout(errorTimer);
    if (errorFocused || !fileError) return;
    errorTimer = setTimeout(() => {
      if (!errorFocused) {
        fileError = null;
      }
    }, 3000);
  }

  function showUnsupportedError() {
    fileError = 'Unsupported file type. Please drop a .txt or .md file.';
    scheduleErrorDismiss();
  }

  function dismissError() {
    fileError = null;
    errorFocused = false;
    if (errorTimer) clearTimeout(errorTimer);
  }

  async function processFile(file: File) {
    if (!isSupportedTemplateFile(file)) {
      showUnsupportedError();
      return;
    }

    dismissError();
    try {
      const content = await file.text();
      onLoadFile(content, file.name);
    } catch {
      fileError = 'Unable to read the selected file.';
      scheduleErrorDismiss();
    }
  }

  function hasDraggedFiles(e: DragEvent): boolean {
    return e.dataTransfer?.types?.includes('Files') ?? false;
  }

  function handleDragEnter(e: DragEvent) {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounter += 1;
    isDragging = true;
  }

  function handleDragOver(e: DragEvent) {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  }

  function handleDragLeave(e: DragEvent) {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounter = Math.max(0, dragCounter - 1);
    if (dragCounter === 0) {
      isDragging = false;
    }
  }

  async function handleDrop(e: DragEvent) {
    e.preventDefault();
    dragCounter = 0;
    isDragging = false;
    const files = e.dataTransfer?.files;
    if (files && files.length > 1) {
      fileError = 'Drop one template file at a time.';
      scheduleErrorDismiss();
      return;
    }
    const file = files?.[0];
    if (file) {
      await processFile(file);
    }
  }

  async function handleFileInputChange(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      await processFile(file);
    }
  }

  function handleTemplateInput() {
    if (activeFileName && template.trim().length === 0) {
      onClearFileBadge();
    }
  }
</script>

<section
  aria-label="Prompt template"
  ondragenter={handleDragEnter}
  ondragover={handleDragOver}
  ondragleave={handleDragLeave}
  ondrop={handleDrop}
  class="relative flex-1 flex flex-col bg-surface-container-lowest rounded-xl overflow-hidden shadow-sm min-h-0"
>
  <!-- Header -->
  <div class="px-4 py-3 bg-surface-container-low flex items-center justify-between gap-2 select-none shrink-0 flex-wrap">
    <div class="flex items-center gap-2 min-w-0">
      <Icon name="terminal" class="text-[15px] text-on-surface-variant shrink-0" />
      <h2 class="font-mono text-code-sm font-semibold tracking-wider text-secondary uppercase m-0 shrink-0">
        Prompt Template
      </h2>
      {#if activeFileName}
        <span
          class="inline-flex items-center gap-1 bg-primary-fixed text-primary font-mono text-code-sm font-medium pl-2 pr-1 py-0.5 rounded-full max-w-[12rem] sm:max-w-[16rem]"
          title={activeFileName}
        >
          <Icon name="description" class="text-[13px] shrink-0" />
          <span class="truncate">{activeFileName}</span>
          <button
            type="button"
            onclick={onClearFileBadge}
            aria-label="Dismiss active file badge"
            class="p-0.5 rounded-full hover:bg-primary/15 text-primary transition-colors cursor-pointer flex items-center justify-center shrink-0"
          >
            <Icon name="close" class="text-[13px]" />
          </button>
        </span>
      {/if}
    </div>
    <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
      <button
        type="button"
        onclick={onSaveToLibrary}
        class="inline-flex items-center gap-1 text-label-sm font-medium text-primary bg-primary-fixed/60 hover:bg-primary-fixed px-2.5 py-1 rounded-md transition-colors cursor-pointer"
        title="Save current template to Prompt Library"
      >
        <Icon name="bookmark_add" class="text-[15px]" />
        <span>Save to Library</span>
      </button>
      <button
        type="button"
        onclick={() => fileInputEl?.click()}
        class="inline-flex items-center gap-1 text-label-sm font-medium text-on-surface-variant hover:text-primary hover:bg-surface-container px-2 py-1 rounded-md transition-colors cursor-pointer"
        title="Load template from .txt or .md file"
      >
        <Icon name="folder_open" class="text-[15px]" />
        <span>Load File</span>
      </button>
      <input
        bind:this={fileInputEl}
        type="file"
        accept=".txt,.md,.markdown,text/plain,text/markdown"
        onchange={handleFileInputChange}
        class="hidden"
        aria-hidden="true"
        tabindex="-1"
      />
      <div class="flex items-center gap-1.5 font-mono text-code-sm text-on-surface-variant bg-surface-container-lowest px-2 py-0.5 rounded shadow-sm">
        <span>Syntax:</span>
        <span class="text-primary font-medium">
          {syntaxMode === 'jinja2' ? '{{variable}}' : '{variable}'}
        </span>
      </div>
    </div>
  </div>

  {#if fileError}
    <div
      role="alert"
      onfocusin={() => {
        errorFocused = true;
        if (errorTimer) clearTimeout(errorTimer);
      }}
      onfocusout={() => {
        errorFocused = false;
        scheduleErrorDismiss();
      }}
      class="mx-4 mt-3 px-3 py-2 rounded-lg bg-error-container text-on-error-container text-body-sm flex items-center justify-between gap-2 shrink-0 shadow-xs"
    >
      <div class="flex items-center gap-2 min-w-0">
        <Icon name="error" class="text-[16px] shrink-0" />
        <span>{fileError}</span>
      </div>
      <button
        type="button"
        onclick={dismissError}
        aria-label="Dismiss error"
        class="p-0.5 rounded hover:bg-on-error-container/10 text-on-error-container cursor-pointer flex items-center justify-center shrink-0"
      >
        <Icon name="close" class="text-[15px]" />
      </button>
    </div>
  {/if}

  {#if syntaxError}
    <div
      role="alert"
      class="mx-4 mt-3 px-3 py-2 rounded-lg bg-error-container text-on-error-container text-body-sm flex items-center gap-2 shrink-0"
    >
      <Icon name="error" class="text-[16px] shrink-0" />
      <span class="font-mono text-code-sm">
        <strong>Line {syntaxError.line}:</strong> {syntaxError.message}
      </span>
    </div>
  {/if}

  <!-- Editor Workspace Canvas -->
  <div class="p-4 flex-1 overflow-auto bg-surface-container-lowest">
    <div class="flex items-start gap-3 min-h-full">
      <!-- Line numbers -->
      <div
        class="select-none flex flex-col text-right font-mono text-code-sm text-outline-variant pr-1 shrink-0"
        style="line-height: 1.5rem;"
        aria-hidden="true"
      >
        {#each lineNumbers as item (item.index)}
          <span class={syntaxError?.line === item.index ? 'text-error font-semibold' : ''}>
            {item.label}
          </span>
        {/each}
      </div>

      <!-- Synchronized Highlighted Backdrop + Native Textarea.
           Lines never soft-wrap; the wrapper grows to the longest line (basis auto,
           no shrink) and the canvas scrolls horizontally, so each logical line is
           exactly one visual row and the line numbers stay aligned. -->
      <div class="relative grow shrink-0 basis-auto min-h-full">
        <pre
          aria-hidden="true"
          class="template-editor-layer m-0 p-0 text-on-surface pointer-events-none select-none min-h-[8rem]"
        >{#each segments as seg}{#if seg.type === 'variable'}<span class="template-token-highlight">{seg.raw}</span>{:else if seg.type === 'tag'}<span class="template-tag-highlight">{seg.raw}</span>{:else}{seg.raw}{/if}{/each}{#if template.endsWith('\n') || template.length === 0}{' '}{/if}</pre>

        <textarea
          bind:value={template}
          oninput={handleTemplateInput}
          aria-label="Prompt template editor"
          spellcheck={false}
          autocorrect="off"
          autocapitalize="none"
          placeholder="Enter your prompt template with {syntaxMode === 'jinja2' ? '{{variables}}' : '{variables}'}..."
          class="template-editor-layer absolute inset-0 w-full h-full resize-none bg-transparent text-transparent caret-on-surface outline-none m-0 p-0 overflow-hidden selection:bg-primary-fixed/50 placeholder:text-outline-variant"
        ></textarea>
      </div>
    </div>
  </div>

  <!-- Drag-and-Drop Overlay -->
  {#if isDragging}
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 z-20 bg-indigo-600/12 backdrop-blur-[2px] border-2 border-dashed border-primary-container rounded-xl flex flex-col items-center justify-center gap-2.5 p-6"
    >
      <div class="w-12 h-12 rounded-xl bg-surface-container-lowest shadow-md flex items-center justify-center text-primary-container">
        <Icon name="upload_file" class="text-[26px]" />
      </div>
      <p class="text-body-md font-semibold text-primary bg-surface-container-lowest/95 px-3.5 py-1.5 rounded-lg shadow-sm">
        Drop .txt or .md template file here
      </p>
    </div>
  {/if}

  <!-- Editor Micro-Footer -->
  <div class="px-4 py-2 bg-surface-container-low flex items-center justify-between text-on-surface-variant font-mono text-code-sm shrink-0">
    <div class="flex items-center gap-2.5 flex-wrap">
      <span class="flex items-center gap-1.5">
        <span class="w-1.5 h-1.5 rounded-full {syntaxError ? 'bg-error' : 'bg-primary-container'}"></span>
        <span>{variableCount} {variableCount === 1 ? 'variable' : 'variables'} detected</span>
      </span>
      <span class="text-outline-variant">·</span>
      <span>UTF-8</span>
      <span class="text-outline-variant">·</span>
      <span>{syntaxMode === 'jinja2' ? 'Jinja2 syntax' : 'Python {var} syntax'}</span>
    </div>
    {#if saveFailed}
      <span class="text-error font-semibold flex items-center gap-1" role="status">
        <Icon name="warning" class="text-[13px]" />
        Not saved
      </span>
    {:else}
      <span class="text-secondary hidden sm:inline">Auto-saved</span>
    {/if}
  </div>
</section>
