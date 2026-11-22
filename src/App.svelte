<script lang="ts">
  import Header from './lib/components/Header.svelte';
  import Sidebar, { type NavSection } from './lib/components/Sidebar.svelte';
  import TemplateEditor from './lib/components/TemplateEditor.svelte';
  import VariablesForm from './lib/components/VariablesForm.svelte';
  import CompiledOutput from './lib/components/CompiledOutput.svelte';
  import {
    compilePromptText,
    DEFAULT_SYNTAX_MODE,
    DEFAULT_TEMPLATE,
    DEFAULT_VALUES,
    detectSyntaxMode,
    extractVariables,
    loadPersistedState,
    parseTemplateSegments,
    savePersistedState,
    type SyntaxMode,
  } from './lib/promptEngine';

  const initial = loadPersistedState();

  let template = $state(initial.template);
  let syntaxMode = $state<SyntaxMode>(initial.syntaxMode);
  let values = $state<Record<string, string>>(initial.values);
  let activeFileName = $state<string | null>(initial.activeFileName ?? null);
  let activeSection = $state<NavSection>('workspace');
  let mobileNavOpen = $state(false);

  let copied = $state(false);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  let previousValuesSnapshot = $state<Record<string, string> | null>(null);
  let undoTimer: ReturnType<typeof setTimeout> | undefined;

  let variables = $derived(extractVariables(template, syntaxMode));
  let segments = $derived(parseTemplateSegments(template, syntaxMode));
  let compiledText = $derived(compilePromptText(template, syntaxMode, values));
  let charCount = $derived(compiledText.length);
  let tokenCount = $derived(Math.ceil(charCount / 4));
  let missingCount = $derived(
    variables.filter((name) => !(values[name] && values[name].trim().length > 0)).length
  );

  // Persist to localStorage whenever template, syntaxMode, values, or activeFileName change
  $effect(() => {
    savePersistedState({
      template,
      syntaxMode,
      values,
      activeFileName,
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
      // Clipboard API fallback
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

  const libraryTemplates: Array<{
    title: string;
    description: string;
    mode: SyntaxMode;
    template: string;
    sampleValues: Record<string, string>;
  }> = [
    {
      title: 'Security Code Review',
      description: 'Audit code snippets for vulnerabilities and performance bottlenecks.',
      mode: 'jinja2',
      template: DEFAULT_TEMPLATE,
      sampleValues: { ...DEFAULT_VALUES },
    },
    {
      title: 'Pull Request Summarizer',
      description: 'Generate structured PR descriptions from git diffs and context.',
      mode: 'python',
      template:
        'Summarize the following {repo_name} pull request for {audience}.\n\nContext:\n{context}\n\nDiff:\n{code_diff}',
      sampleValues: {
        repo_name: 'prompt-fill',
        audience: 'engineering reviewers',
      },
    },
    {
      title: 'SQL Query Optimizer',
      description: 'Analyze slow SQL queries and suggest indexes or rewrites.',
      mode: 'jinja2',
      template:
        'You are a {{db_engine}} performance expert. Analyze this query and explain how to optimize it for {{workload_type}}.\n\nQuery:\n{{sql_code}}',
      sampleValues: {
        db_engine: 'PostgreSQL 16',
        workload_type: 'high-concurrency OLTP',
      },
    },
  ];

  function loadLibraryTemplate(item: (typeof libraryTemplates)[number]) {
    template = item.template;
    syntaxMode = item.mode;
    values = { ...item.sampleValues };
    activeFileName = null;
    previousValuesSnapshot = null;
    activeSection = 'workspace';
  }

  function restoreDefaultSample() {
    template = DEFAULT_TEMPLATE;
    syntaxMode = DEFAULT_SYNTAX_MODE;
    values = { ...DEFAULT_VALUES };
    activeFileName = null;
    previousValuesSnapshot = null;
    activeSection = 'workspace';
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
  <main class="relative pt-14 w-full bg-surface">
    {#if activeSection === 'workspace'}
      <div class="flex flex-col w-full lg:h-[calc(100vh-3.5rem)]">
        <div class="p-4 lg:p-5 gap-4 lg:gap-5 grid grid-cols-1 lg:grid-cols-2 h-full lg:overflow-hidden bg-background">
          <!-- LEFT COLUMN: Template Editor + Dynamic Inputs -->
          <div class="flex flex-col gap-4 h-full lg:overflow-hidden min-w-0 min-h-[32rem] lg:min-h-0">
            <TemplateEditor
              bind:template
              {syntaxMode}
              {segments}
              variableCount={variables.length}
              {activeFileName}
              onLoadFile={handleLoadTemplateFile}
              onClearFileBadge={() => (activeFileName = null)}
            />
            <VariablesForm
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
              {segments}
              {values}
              {charCount}
              {tokenCount}
              {missingCount}
              {copied}
              onCopy={handleCopy}
            />
          </div>
        </div>
      </div>
    {:else if activeSection === 'library'}
      <div class="p-6 max-w-4xl mx-auto">
        <div class="mb-6">
          <h1 class="text-headline-sm font-semibold text-on-surface">Prompt Library</h1>
          <p class="text-body-md text-secondary mt-1">
            Load a starter template into your workspace.
          </p>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          {#each libraryTemplates as item (item.title)}
            <div class="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4">
              <div>
                <div class="flex items-center justify-between gap-2 mb-2">
                  <h2 class="text-body-md font-semibold text-on-surface">{item.title}</h2>
                  <span class="font-mono text-code-sm bg-primary-fixed text-primary px-2 py-0.5 rounded">
                    {item.mode === 'jinja2' ? '{{var}}' : '{var}'}
                  </span>
                </div>
                <p class="text-body-sm text-secondary">{item.description}</p>
              </div>
              <button
                type="button"
                onclick={() => loadLibraryTemplate(item)}
                class="self-start text-label-md font-medium bg-surface-container hover:bg-primary-fixed text-primary px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
              >
                Load into Workspace
              </button>
            </div>
          {/each}
        </div>
      </div>
    {:else}
      <div class="p-6 max-w-2xl mx-auto">
        <div class="bg-surface-container-lowest rounded-xl p-6 shadow-sm">
          <h1 class="text-headline-sm font-semibold text-on-surface mb-2">
            {activeSection === 'history' ? 'History & Diffs' : 'Workspace Settings'}
          </h1>
          <p class="text-body-md text-secondary mb-4">
            Your template, active syntax mode, and variable values are automatically saved in browser <code class="font-mono bg-surface-container px-1.5 py-0.5 rounded">localStorage</code>.
          </p>
          <div class="flex items-center gap-3">
            <button
              type="button"
              onclick={restoreDefaultSample}
              class="text-label-md font-medium bg-primary-container hover:bg-primary text-on-primary px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Restore Default Sample Prompt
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
