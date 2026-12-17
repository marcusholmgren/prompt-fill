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
  import SyntaxGuideDrawer from './lib/components/SyntaxGuideDrawer.svelte';
  import ToastContainer from './lib/components/ToastContainer.svelte';
  import type { PromptRecord } from './lib/db';
  import {
    DEFAULT_SYNTAX_MODE,
    DEFAULT_TEMPLATE,
    DEFAULT_VALUES,
    STORAGE_KEY,
    loadPersistedState,
    parsePersistedState,
    savePersistedState,
    type PersistedState,
    type SyntaxMode,
  } from './lib/promptEngine';
  import {
    collectMissing,
    compileTemplate,
    detectSyntaxMode,
    renderCompiledSegments,
    type CompileSuccess,
  } from './lib/template';
  import { libraryStore } from './lib/stores/library.svelte';
  import { toastStore } from './lib/stores/toast.svelte';

  const SAVE_DEBOUNCE_MS = 300;

  const initial = loadPersistedState();

  let template = $state(initial.template);
  let syntaxMode = $state<SyntaxMode>(initial.syntaxMode);
  let values = $state<Record<string, string>>(initial.values);
  let activeFileName = $state<string | null>(initial.activeFileName);
  let includeMarkdownMetadata = $state<boolean>(initial.includeMarkdownMetadata);
  let defaultSyntaxMode = $state<SyntaxMode>(initial.defaultSyntaxMode);
  let activeSection = $state<NavSection>('workspace');
  let mobileNavOpen = $state(false);

  let saveFromWorkspaceOpen = $state(false);
  let syntaxGuideOpen = $state(false);

  let copied = $state(false);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  let previousValuesSnapshot = $state<Record<string, string> | null>(null);
  let undoTimer: ReturnType<typeof setTimeout> | undefined;

  let saveFailed = $state(false);
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingSave: PersistedState | null = null;
  // JSON of what localStorage holds (as far as this tab knows). Lets the save effect
  // skip no-op writes, so loading or adopting another tab's state never echoes back.
  let lastPersistedJson = JSON.stringify(initial);

  function plainTextCompile(source: string, mode: SyntaxMode): CompileSuccess {
    return {
      ok: true,
      mode,
      ast: [{ type: 'text', value: source }],
      variables: [],
      variableRoles: {},
      editorSegments: [{ type: 'text', raw: source }],
    };
  }

  // Compile the current template. While it has a syntax error, keep previewing the
  // last valid AST, but only if it was compiled in the same syntax mode.
  let compileResult = $derived(compileTemplate(template, syntaxMode));
  let lastValidCompile: CompileSuccess | null = null; // plain cache, not reactive state
  let activeCompile = $derived.by((): CompileSuccess => {
    if (compileResult.ok) {
      lastValidCompile = compileResult;
      return compileResult;
    }
    if (lastValidCompile && lastValidCompile.mode === compileResult.mode) {
      return lastValidCompile;
    }
    return plainTextCompile(template, syntaxMode);
  });
  let syntaxError = $derived(compileResult.ok ? null : compileResult.error);
  let variables = $derived(activeCompile.variables);
  let variableRoles = $derived(activeCompile.variableRoles);
  let editorSegments = $derived(compileResult.editorSegments);
  let renderedSegments = $derived(renderCompiledSegments(activeCompile, values));
  let compiledText = $derived(renderedSegments.map((s) => s.text).join(''));
  let charCount = $derived(compiledText.length);
  let tokenCount = $derived(Math.ceil(charCount / 4));
  // Count what is actually unresolved in the output, not which inputs are empty
  let missingCount = $derived(collectMissing(renderedSegments).length);

  function currentState(): PersistedState {
    return {
      template,
      syntaxMode,
      values: { ...values },
      activeFileName,
      includeMarkdownMetadata,
      defaultSyntaxMode,
    };
  }

  function flushSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = undefined;
    if (!pendingSave) return;
    const snapshot = pendingSave;
    const ok = savePersistedState(snapshot);
    pendingSave = null;
    if (ok) lastPersistedJson = JSON.stringify(snapshot);
    if (!ok && !saveFailed) {
      toastStore.push(
        'Workspace changes could not be saved: browser storage is full or blocked. Copy your template somewhere safe.',
        'error',
        8000
      );
    } else if (ok && saveFailed) {
      toastStore.push('Workspace saving works again.', 'success');
    }
    saveFailed = !ok;
  }

  // Persist workspace state to localStorage, debounced so large templates are not
  // re-serialized on every keystroke.
  $effect(() => {
    const next = currentState();
    if (saveTimer) clearTimeout(saveTimer);
    if (JSON.stringify(next) === lastPersistedJson && !saveFailed) {
      pendingSave = null;
      return;
    }
    pendingSave = next;
    saveTimer = setTimeout(flushSave, SAVE_DEBOUNCE_MS);
  });

  function applyRemoteState(next: PersistedState) {
    lastPersistedJson = JSON.stringify(next);
    template = next.template;
    syntaxMode = next.syntaxMode;
    values = next.values;
    activeFileName = next.activeFileName;
    includeMarkdownMetadata = next.includeMarkdownMetadata;
    defaultSyntaxMode = next.defaultSyntaxMode;
  }

  onMount(() => {
    // Initialize IndexedDB library strictly in the browser
    libraryStore.init().catch(() => {
      // libraryStore already pushes an error toast
    });

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushSave();
    };
    // Another tab saved its workspace: adopt it unless we have unsaved edits of our
    // own, which will be written (and win) a moment later.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || event.newValue === null || pendingSave) return;
      applyRemoteState(parsePersistedState(event.newValue));
    };

    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);
    return () => {
      flushSave();
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
    };
  });

  /** Keep only values for variables the new template actually uses. */
  function valuesForTemplate(source: string, mode: SyntaxMode): Record<string, string> {
    const compiled = compileTemplate(source, mode);
    if (!compiled.ok) return values;
    const keep = new Set(compiled.variables);
    return Object.fromEntries(Object.entries(values).filter(([key]) => keep.has(key)));
  }

  function resetUndo() {
    previousValuesSnapshot = null;
    if (undoTimer) clearTimeout(undoTimer);
  }

  interface WorkspaceSnapshot {
    template: string;
    syntaxMode: SyntaxMode;
    values: Record<string, string>;
    activeFileName: string | null;
  }

  const REPLACE_UNDO_MS = 10000;

  /**
   * The one way to swap the workspace template (file load, library prompt, example
   * snippet, default sample). Values for variables the new template does not use are
   * dropped unless given explicitly, and an Undo toast restores the previous template,
   * mode, values and file name, so no replacement silently destroys work.
   */
  function replaceTemplate(next: Omit<WorkspaceSnapshot, 'values'> & { values?: Record<string, string> }, message: string) {
    const before: WorkspaceSnapshot = { template, syntaxMode, values: { ...values }, activeFileName };
    values = next.values ? { ...next.values } : valuesForTemplate(next.template, next.syntaxMode);
    template = next.template;
    syntaxMode = next.syntaxMode;
    activeFileName = next.activeFileName;
    resetUndo();
    activeSection = 'workspace';

    const lostWork = before.template.trim().length > 0 && before.template !== next.template;
    if (!lostWork) {
      toastStore.push(message, 'info');
      return;
    }
    const replacedTemplate = template;
    const replacedMode = syntaxMode;
    toastStore.push(message, 'info', REPLACE_UNDO_MS, {
      label: 'Undo',
      run: () => {
        // Never throw away edits made after the replacement
        if (template !== replacedTemplate || syntaxMode !== replacedMode) {
          toastStore.push('The template was edited after it was replaced, so the previous one was not restored.', 'warning');
          return;
        }
        template = before.template;
        syntaxMode = before.syntaxMode;
        values = before.values;
        activeFileName = before.activeFileName;
        resetUndo();
        activeSection = 'workspace';
      },
    });
  }

  function handleLoadTemplateFile(content: string, fileName: string) {
    const mode = detectSyntaxMode(content) ?? defaultSyntaxMode;
    replaceTemplate({ template: content, syntaxMode: mode, activeFileName: fileName }, `Loaded "${fileName}".`);
  }

  function handleUpdateValue(name: string, val: string) {
    values = { ...values, [name]: val };
    if (previousValuesSnapshot) resetUndo();
  }

  function handleClearValues() {
    const hasAnyValue = variables.some((name) => (values[name] ?? '').trim().length > 0);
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
    resetUndo();
  }

  function markCopied() {
    copied = true;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied = false;
    }, 1800);
  }

  function legacyCopy(text: string): boolean {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(textarea);
    return ok;
  }

  async function handleCopy() {
    // The preview shows the last valid compile during a syntax error; never let a
    // stale prompt reach the clipboard.
    if (syntaxError) {
      toastStore.push(`Fix the template syntax error on line ${syntaxError.line} before copying.`, 'warning');
      return;
    }
    const text = compiledText;
    try {
      await navigator.clipboard.writeText(text);
      markCopied();
    } catch {
      if (legacyCopy(text)) {
        markCopied();
      } else {
        toastStore.push('Copy failed. Select the compiled output and copy it manually.', 'error');
      }
    }
  }

  function handleOpenLibraryPrompt(prompt: PromptRecord) {
    replaceTemplate(
      { template: prompt.body, syntaxMode: prompt.syntaxMode, activeFileName: prompt.title },
      `Opened "${prompt.title}" in the workspace.`
    );
  }

  async function handleSaveWorkspaceToLibrary(data: {
    title: string;
    body: string;
    tags: string[];
    syntaxMode: SyntaxMode;
  }) {
    await libraryStore.create(data);
    saveFromWorkspaceOpen = false;
    toastStore.push(`Saved "${data.title}" to Prompt Library.`, 'success');
  }

  function handleInsertStarterSnippet(snippetTemplate: string, mode: SyntaxMode) {
    replaceTemplate({ template: snippetTemplate, syntaxMode: mode, activeFileName: null }, 'Inserted the example template.');
  }

  function restoreDefaultSample() {
    replaceTemplate(
      { template: DEFAULT_TEMPLATE, syntaxMode: DEFAULT_SYNTAX_MODE, values: DEFAULT_VALUES, activeFileName: null },
      'Restored default sample prompt.'
    );
  }
</script>

<Header
  {syntaxMode}
  onSyntaxChange={(mode) => (syntaxMode = mode)}
  onOpenSyntaxGuide={() => (syntaxGuideOpen = true)}
  onClearAll={handleClearValues}
  onUndoClear={handleUndoClear}
  canUndoClear={previousValuesSnapshot !== null}
  onCopy={handleCopy}
  copyDisabled={syntaxError !== null}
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
              {saveFailed}
              onLoadFile={handleLoadTemplateFile}
              onClearFileBadge={() => (activeFileName = null)}
              onSaveToLibrary={() => (saveFromWorkspaceOpen = true)}
            />
            <VariablesPanel
              {variables}
              {variableRoles}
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
              copyDisabled={syntaxError !== null}
              onCopy={handleCopy}
            />
          </div>
        </div>
      </div>
    {:else if activeSection === 'library'}
      <PromptLibrary
        {includeMarkdownMetadata}
        {defaultSyntaxMode}
        onOpenInWorkspace={handleOpenLibraryPrompt}
        onSaveWorkspacePrompt={() => (saveFromWorkspaceOpen = true)}
      />
    {:else if activeSection === 'settings'}
      <SettingsView
        {defaultSyntaxMode}
        {includeMarkdownMetadata}
        onDefaultSyntaxChange={(mode) => (defaultSyntaxMode = mode)}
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
  initialSyntaxMode={syntaxMode}
  onSave={handleSaveWorkspaceToLibrary}
  onCancel={() => (saveFromWorkspaceOpen = false)}
/>

<SyntaxGuideDrawer
  open={syntaxGuideOpen}
  onClose={() => (syntaxGuideOpen = false)}
  onInsertSnippet={handleInsertStarterSnippet}
/>

<ToastContainer />
