<script lang="ts">
  import { onMount } from 'svelte';
  import Header from './lib/components/Header.svelte';
  import Sidebar, { type NavSection } from './lib/components/Sidebar.svelte';
  import TemplateEditor from './lib/components/TemplateEditor.svelte';
  import VariablesPanel from './lib/components/VariablesPanel.svelte';
  import CompiledOutput from './lib/components/CompiledOutput.svelte';
  import PromptLibrary from './lib/components/PromptLibrary.svelte';
  import SettingsView from './lib/components/SettingsView.svelte';
  import PromptFormModal from './lib/components/PromptFormModal.svelte';
  import ToastContainer from './lib/components/ToastContainer.svelte';
  import type { PromptRecord } from './lib/db';
  import {
    DEFAULT_SYNTAX_MODE,
    DEFAULT_TEMPLATE,
    DEFAULT_VALUES,
    detectSyntaxMode,
    loadPersistedState,
    savePersistedState,
    type SyntaxMode,
  } from './lib/promptEngine';
  import {
    compileTemplate,
    renderCompiledSegments,
    type CompileSuccess,
  } from './lib/template';
  import { libraryStore } from './lib/stores/library.svelte';
  import { toastStore } from './lib/stores/toast.svelte';

  const initial = loadPersistedState();

  let template = $state(initial.template);
  let syntaxMode = $state<SyntaxMode>(initial.syntaxMode);
  let values = $state<Record<string, string>>(initial.values);
  let activeFileName = $state<string | null>(initial.activeFileName ?? null);
  let includeMarkdownMetadata = $state<boolean>(initial.includeMarkdownMetadata ?? true);
  let activeSection = $state<NavSection>('workspace');
  let mobileNavOpen = $state(false);

  let saveFromWorkspaceOpen = $state(false);

  let copied = $state(false);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  let previousValuesSnapshot = $state<Record<string, string> | null>(null);
  let undoTimer: ReturnType<typeof setTimeout> | undefined;

  // Compile current template and keep last valid AST so preview stays intact on syntax error
  let compileResult = $derived(compileTemplate(template, syntaxMode));
  const initialCompiled = compileTemplate(initial.template, initial.syntaxMode);
  let lastValidCompile = $state<CompileSuccess>(
    initialCompiled.ok
      ? initialCompiled
      : {
          ok: true,
          mode: initial.syntaxMode,
          ast: [{ type: 'text', value: initial.template }],
          variables: [],
          editorSegments: [{ type: 'text', raw: initial.template }],
        }
  );

  $effect(() => {
    if (compileResult.ok) {
      lastValidCompile = compileResult;
    }
  });

  let activeCompile = $derived(compileResult.ok ? compileResult : lastValidCompile);
  let syntaxError = $derived(compileResult.ok ? null : compileResult.error);
  let variables = $derived(activeCompile.variables);
  let editorSegments = $derived(compileResult.editorSegments);
  let renderedSegments = $derived(renderCompiledSegments(activeCompile, values));
  let compiledText = $derived(renderedSegments.map((s) => s.text).join(''));
  let charCount = $derived(compiledText.length);
  let tokenCount = $derived(Math.ceil(charCount / 4));
  let missingCount = $derived(
    variables.filter((name) => !(values[name] && values[name].trim().length > 0)).length
  );

  // Initialize IndexedDB library strictly in the browser via onMount
  onMount(() => {
    libraryStore.init().catch(() => {
      // libraryStore already pushes an error toast
    });
  });

  // Persist workspace state to localStorage
  $effect(() => {
    savePersistedState({
      template,
      syntaxMode,
      values,
      activeFileName,
      includeMarkdownMetadata,
    });
  });

  function handleLoadTemplateFile(content: string, fileName: string) {
    template = content;
    activeFileName = fileName;
    const detected = detectSyntaxMode(content);
    if (detected && detected !== syntaxMode) {
      syntaxMode = detected;
    }
    previousValuesSnapshot = null;
    if (undoTimer) clearTimeout(undoTimer);
  }

  function handleUpdateValue(name: string, val: string) {
    values = { ...values, [name]: val };
    if (previousValuesSnapshot) {
      previousValuesSnapshot = null;
      if (undoTimer) clearTimeout(undoTimer);
    }
  }

  function handleClearValues() {
    activeFileName = null;
    const hasAnyValue = Object.values(values).some((v) => v && v.trim().length > 0);
    if (!hasAnyValue) return;

    previousValuesSnapshot = { ...values };
    values = {};

    if (undoTimer) clearTimeout(undoTimer);
    undoTimer = setTimeout(() => {
      previousValuesSnapshot = null;
    }, 5000);
  }

  function handleUndoClear() {
    if (!previousValuesSnapshot) return;
    values = { ...previousValuesSnapshot };
    previousValuesSnapshot = null;
    if (undoTimer) clearTimeout(undoTimer);
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(compiledText);
      copied = true;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copied = false;
      }, 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = compiledText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      copied = true;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copied = false;
      }, 1800);
    }
  }

  function handleOpenLibraryPrompt(prompt: PromptRecord, mode: SyntaxMode) {
    template = prompt.body;
    syntaxMode = mode;
    activeFileName = prompt.title;
    previousValuesSnapshot = null;
    if (undoTimer) clearTimeout(undoTimer);
    activeSection = 'workspace';
  }

  async function handleSaveWorkspaceToLibrary(data: { title: string; body: string; tags: string[] }) {
    await libraryStore.create(data);
    saveFromWorkspaceOpen = false;
    toastStore.push(`Saved "${data.title}" to Prompt Library.`, 'success');
  }

  function restoreDefaultSample() {
    template = DEFAULT_TEMPLATE;
    syntaxMode = DEFAULT_SYNTAX_MODE;
    values = { ...DEFAULT_VALUES };
    activeFileName = null;
    previousValuesSnapshot = null;
    activeSection = 'workspace';
    toastStore.push('Restored default sample prompt.', 'info');
  }
</script>

<Header
  {syntaxMode}
  onSyntaxChange={(mode) => (syntaxMode = mode)}
  onClearAll={handleClearValues}
  onUndoClear={handleUndoClear}
  canUndoClear={previousValuesSnapshot !== null}
  onCopy={handleCopy}
  {copied}
  onToggleMobileNav={() => (mobileNavOpen = !mobileNavOpen)}
/>

<Sidebar
  {activeSection}
  onSelectSection={(sec) => {
    activeSection = sec;
    mobileNavOpen = false;
  }}
  variableCount={variables.length}
  mobileOpen={mobileNavOpen}
/>

{#if mobileNavOpen}
  <button
    type="button"
    aria-label="Close navigation"
    onclick={() => (mobileNavOpen = false)}
    class="fixed inset-0 top-14 bg-on-surface/20 z-30 lg:hidden"
  ></button>
{/if}

<div class="lg:pl-60">
  <main class="relative pt-14 w-full bg-surface min-h-screen">
    {#if activeSection === 'workspace'}
      <div class="flex flex-col w-full lg:h-[calc(100vh-3.5rem)]">
        <div class="p-4 lg:p-5 gap-4 lg:gap-5 grid grid-cols-1 lg:grid-cols-2 h-full lg:overflow-hidden bg-background">
          <!-- LEFT COLUMN: Template Editor + Dynamic Inputs -->
          <div class="flex flex-col gap-4 h-full lg:overflow-hidden min-w-0 min-h-[32rem] lg:min-h-0">
            <TemplateEditor
              bind:template
              {syntaxMode}
              segments={editorSegments}
              variableCount={variables.length}
              {activeFileName}
              {syntaxError}
              onLoadFile={handleLoadTemplateFile}
              onClearFileBadge={() => (activeFileName = null)}
              onSaveToLibrary={() => (saveFromWorkspaceOpen = true)}
            />
            <VariablesPanel
              {variables}
              {values}
              onUpdateValue={handleUpdateValue}
              onReset={handleClearValues}
              onUndoReset={handleUndoClear}
              canUndoReset={previousValuesSnapshot !== null}
            />
          </div>

          <!-- RIGHT COLUMN: Live Output Preview -->
          <div class="h-full min-w-0 min-h-[24rem] lg:min-h-0">
            <CompiledOutput
              {renderedSegments}
              {charCount}
              {tokenCount}
              {missingCount}
              {syntaxError}
              {copied}
              onCopy={handleCopy}
            />
          </div>
        </div>
      </div>
    {:else if activeSection === 'library'}
      <PromptLibrary
        {includeMarkdownMetadata}
        onOpenInWorkspace={handleOpenLibraryPrompt}
        onSaveWorkspacePrompt={() => (saveFromWorkspaceOpen = true)}
      />
    {:else if activeSection === 'settings'}
      <SettingsView
        defaultSyntaxMode={syntaxMode}
        {includeMarkdownMetadata}
        onDefaultSyntaxChange={(mode) => (syntaxMode = mode)}
        onIncludeMarkdownMetadataChange={(enabled) => (includeMarkdownMetadata = enabled)}
        onRestoreDefaultSample={restoreDefaultSample}
      />
    {:else}
      <div class="p-6 max-w-2xl mx-auto">
        <div class="bg-surface-container-lowest rounded-xl p-6 shadow-sm">
          <h1 class="text-headline-sm font-semibold text-on-surface mb-2">History &amp; Diffs</h1>
          <p class="text-body-md text-secondary mb-4">
            Your workspace template and variable values are saved locally in <code class="font-mono bg-surface-container px-1.5 py-0.5 rounded">localStorage</code>, and your reusable prompt library is stored locally in <code class="font-mono bg-surface-container px-1.5 py-0.5 rounded">IndexedDB</code>.
          </p>
          <div class="flex items-center gap-3">
            <button
              type="button"
              onclick={() => (activeSection = 'library')}
              class="text-label-md font-medium bg-primary-container hover:bg-primary text-on-primary px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Open Prompt Library
            </button>
            <button
              type="button"
              onclick={() => (activeSection = 'workspace')}
              class="text-label-md font-medium text-secondary hover:text-on-surface px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Back to Workspace
            </button>
          </div>
        </div>
      </div>
    {/if}
  </main>
</div>

<PromptFormModal
  open={saveFromWorkspaceOpen}
  mode="create"
  initialTitle={activeFileName ? activeFileName.replace(/\.(txt|md|markdown)$/i, '') : ''}
  initialBody={template}
  onSave={handleSaveWorkspaceToLibrary}
  onCancel={() => (saveFromWorkspaceOpen = false)}
/>

<ToastContainer />
