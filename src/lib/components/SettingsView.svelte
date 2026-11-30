<script lang="ts">
  import Icon from './Icon.svelte';
  import { DB_VERSION } from '../db';
  import { downloadPromptsJsonExport } from '../downloads';
  import { libraryStore } from '../stores/library.svelte';
  import { toastStore } from '../stores/toast.svelte';
  import type { SyntaxMode } from '../template';
  import ConfirmModal from './ConfirmModal.svelte';

  interface Props {
    defaultSyntaxMode: SyntaxMode;
    includeMarkdownMetadata: boolean;
    onDefaultSyntaxChange: (mode: SyntaxMode) => void;
    onIncludeMarkdownMetadataChange: (enabled: boolean) => void;
    onRestoreDefaultSample: () => void;
  }

  let {
    defaultSyntaxMode,
    includeMarkdownMetadata,
    onDefaultSyntaxChange,
    onIncludeMarkdownMetadataChange,
    onRestoreDefaultSample,
  }: Props = $props();

  let exporting = $state(false);
  let importing = $state(false);
  let deleteAllModalOpen = $state(false);
  let deletingAll = $state(false);
  let importInputEl: HTMLInputElement | undefined;

  let requestingPersistence = $state(false);
  /** Origin-wide usage/quota from navigator.storage.estimate(), when supported. */
  let estimate = $state<{ usage: number; quota: number } | null>(null);

  let promptCount = $derived(libraryStore.prompts.length);
  let approxBytes = $derived(
    new TextEncoder().encode(JSON.stringify(libraryStore.prompts)).length
  );
  let approxKb = $derived((approxBytes / 1024).toFixed(1));
  let usagePercent = $derived(
    estimate && estimate.quota > 0
      ? Math.min(100, Math.max(estimate.usage > 0 ? 1 : 0, Math.round((estimate.usage / estimate.quota) * 100)))
      : null
  );

  function formatBytes(bytes: number): string {
    if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
    if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  async function refreshEstimate() {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return;
    try {
      const { usage = 0, quota = 0 } = await navigator.storage.estimate();
      estimate = { usage, quota };
    } catch {
      estimate = null;
    }
  }

  // Measure on mount and again after library changes
  $effect(() => {
    void libraryStore.prompts.length;
    void refreshEstimate();
  });

  async function handleRequestPersistence() {
    requestingPersistence = true;
    try {
      const granted = await libraryStore.requestPersistence();
      toastStore.push(
        granted
          ? 'Persistent storage granted: the browser will not evict your library under storage pressure.'
          : 'The browser declined persistent storage. Export your library regularly as a backup.',
        granted ? 'success' : 'warning'
      );
    } finally {
      requestingPersistence = false;
    }
  }

  async function handleExportAll() {
    if (exporting) return;
    exporting = true;
    try {
      const payload = await libraryStore.exportAll();
      downloadPromptsJsonExport(payload);
      toastStore.push(
        `Exported ${payload.prompts.length} ${payload.prompts.length === 1 ? 'prompt' : 'prompts'} to JSON.`,
        'success'
      );
    } catch {
      // libraryStore already surfaced an error toast
    } finally {
      exporting = false;
    }
  }

  async function handleImportFileChange(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    importing = true;
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        toastStore.push('Invalid JSON file. Please select a valid PromptFill export archive.', 'error');
        return;
      }
      const { imported, updated, skipped } = await libraryStore.importArchive(parsed, defaultSyntaxMode);
      const parts = [`${imported} new`];
      if (updated > 0) parts.push(`${updated} updated (archive copy was newer)`);
      if (skipped > 0) parts.push(`${skipped} skipped (local copy is same or newer)`);
      toastStore.push(`Import complete: ${parts.join(', ')}.`, 'success', 6500);
    } catch {
      // libraryStore already surfaces the error toast
    } finally {
      importing = false;
    }
  }

  async function handleConfirmDeleteAll() {
    deletingAll = true;
    try {
      await libraryStore.deleteAll();
      deleteAllModalOpen = false;
      toastStore.push('All prompts deleted from IndexedDB.', 'info');
    } catch {
      // libraryStore already surfaced an error toast
    } finally {
      deletingAll = false;
    }
  }
</script>

<div class="w-full max-w-3xl mx-auto px-6 py-6 flex flex-col gap-6">
  <!-- Page Header -->
  <div class="flex flex-col gap-1">
    <div class="flex items-center gap-2">
      <span class="font-mono text-code-sm uppercase tracking-wider text-primary bg-primary-fixed px-2 py-0.5 rounded font-medium">
        Workspace Config
      </span>
      <span class="font-mono text-code-sm text-secondary">·</span>
      <span class="font-mono text-code-sm text-secondary">Local-First</span>
    </div>
    <h1 class="text-headline-lg font-semibold text-on-surface m-0">Settings</h1>
    <p class="text-body-md text-secondary m-0">
      Configure workspace defaults, Markdown export format, and browser IndexedDB storage.
    </p>
  </div>

  <!-- Section 1: Workspace & Editor Preferences -->
  <section class="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden flex flex-col">
    <div class="flex items-center justify-between px-6 py-4 bg-surface-container-low">
      <div class="flex items-center gap-2.5">
        <Icon name="tune" class="text-[20px] text-primary" />
        <h2 class="text-headline-sm font-semibold text-on-surface m-0">Workspace &amp; Editor Preferences</h2>
      </div>
      <span class="font-mono text-code-sm text-secondary">Auto-applied</span>
    </div>

    <div class="p-6 flex flex-col gap-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
        <div class="flex flex-col gap-0.5 min-w-0">
          <span class="text-label-md font-medium text-on-surface">Default Template Syntax</span>
          <span class="text-body-sm text-secondary">Used when a loaded file or new library prompt has no detectable placeholder syntax. Switch the current workspace from the header.</span>
        </div>
        <div
          aria-label="Default Template Syntax"
          role="group"
          class="flex items-center gap-1 bg-surface-container-low p-1 rounded-lg self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            aria-pressed={defaultSyntaxMode === 'python'}
            onclick={() => onDefaultSyntaxChange('python')}
            class="font-mono text-code-sm px-3 py-1.5 rounded transition-all cursor-pointer {defaultSyntaxMode === 'python'
              ? 'bg-surface-container-lowest text-primary shadow-sm font-semibold'
              : 'text-on-surface-variant hover:text-on-surface'}"
          >
            Python {'{var}'}
          </button>
          <button
            type="button"
            aria-pressed={defaultSyntaxMode === 'jinja2'}
            onclick={() => onDefaultSyntaxChange('jinja2')}
            class="font-mono text-code-sm px-3 py-1.5 rounded transition-all cursor-pointer {defaultSyntaxMode === 'jinja2'
              ? 'bg-surface-container-lowest text-primary shadow-sm font-semibold'
              : 'text-on-surface-variant hover:text-on-surface'}"
          >
            Jinja2 {'{{var}}'}
          </button>
        </div>
      </div>

      <div class="flex items-center justify-between gap-4 py-2.5 px-3 -mx-3 bg-surface-container-low/50 rounded-lg">
        <div class="flex flex-col gap-0.5 min-w-0">
          <span class="text-label-md font-medium text-on-surface">Include variable metadata in Markdown (.md) exports</span>
          <span class="text-body-sm text-secondary">Adds YAML frontmatter with detected variables when downloading .md files.</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={includeMarkdownMetadata}
          aria-label="Include variable metadata in Markdown exports"
          onclick={() => onIncludeMarkdownMetadataChange(!includeMarkdownMetadata)}
          class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 {includeMarkdownMetadata
            ? 'bg-primary-container'
            : 'bg-surface-container-high'}"
        >
          <span
            class="pointer-events-none inline-block h-5 w-5 translate-y-0.5 rounded-full bg-on-primary shadow-sm transition-transform duration-200 {includeMarkdownMetadata
              ? 'translate-x-5'
              : 'translate-x-0.5'}"
          ></span>
        </button>
      </div>

      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div class="flex flex-col gap-0.5 min-w-0">
          <span class="text-label-md font-medium text-on-surface">Workspace Sample Prompt</span>
          <span class="text-body-sm text-secondary">Reset the active workspace editor to the default starter template.</span>
        </div>
        <button
          type="button"
          onclick={onRestoreDefaultSample}
          class="text-label-md font-medium bg-surface-container-low hover:bg-surface-container text-on-surface px-3.5 py-2 rounded-lg transition-colors cursor-pointer self-start sm:self-auto shrink-0"
        >
          Restore Default Sample
        </button>
      </div>
    </div>
  </section>

  <!-- Section 2: Browser IndexedDB Storage -->
  <section class="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden flex flex-col">
    <div class="flex items-center justify-between px-6 py-4 bg-surface-container-low">
      <div class="flex items-center gap-2.5">
        <Icon name="database" class="text-[20px] text-primary" />
        <h2 class="text-headline-sm font-semibold text-on-surface m-0">Browser IndexedDB Storage</h2>
      </div>
      <span class="font-mono text-code-sm bg-surface-container text-primary px-2 py-0.5 rounded">
        IndexedDB v{DB_VERSION}
      </span>
    </div>

    <div class="p-6 flex flex-col gap-5">
      <!-- Storage Meter -->
      <div class="flex flex-col gap-2 bg-surface-container-low p-3.5 rounded-lg">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="font-mono text-code-sm text-on-surface">
            {promptCount} {promptCount === 1 ? 'prompt template' : 'prompt templates'} stored · ~{approxKb} KB of prompt data
          </span>
          <span class="flex items-center gap-2">
            <span class="font-mono text-code-sm text-secondary">
              {libraryStore.isPersisted ? 'Persistent' : 'Best-effort'}
            </span>
            {#if !libraryStore.isPersisted}
              <button
                type="button"
                disabled={requestingPersistence}
                onclick={handleRequestPersistence}
                class="text-label-sm font-medium text-primary hover:underline cursor-pointer disabled:opacity-50"
              >
                Make persistent
              </button>
            {/if}
          </span>
        </div>
        {#if estimate && usagePercent !== null}
          <div class="w-full h-1.5 bg-surface-container-high rounded-full overflow-hidden">
            <div
              class="h-full bg-primary-container rounded-full transition-all duration-300"
              style={`width: ${usagePercent}%`}
            ></div>
          </div>
          <span class="font-mono text-code-sm text-secondary">
            {formatBytes(estimate.usage)} of {formatBytes(estimate.quota)} available to this site ({usagePercent}%)
          </span>
        {/if}
      </div>

      <!-- Export All Prompts -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex flex-col gap-0.5">
          <span class="text-label-md font-medium text-on-surface">Export All Prompts</span>
          <span class="text-body-sm text-secondary">
            Download all library prompts (including examples) as a JSON archive.
          </span>
        </div>
        <button
          type="button"
          disabled={exporting}
          onclick={handleExportAll}
          class="text-label-md font-medium bg-surface-container-low hover:bg-surface-container text-on-surface px-3.5 py-2 rounded-lg flex items-center gap-2 self-start sm:self-auto transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          <Icon name="download" class="text-[18px] text-primary" />
          <span>{exporting ? 'Exporting...' : `Export All Prompts (${promptCount})`}</span>
        </button>
      </div>

      <!-- Import Prompts -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex flex-col gap-0.5">
          <span class="text-label-md font-medium text-on-surface">Import Prompts</span>
          <span class="text-body-sm text-secondary">
            Restore or merge prompts from a previously exported JSON archive.
          </span>
        </div>
        <div class="self-start sm:self-auto shrink-0">
          <button
            type="button"
            disabled={importing}
            onclick={() => importInputEl?.click()}
            class="text-label-md font-medium bg-surface-container-low hover:bg-surface-container text-on-surface px-3.5 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Icon name="upload" class="text-[18px] text-primary" />
            <span>{importing ? 'Importing...' : 'Import JSON Archive'}</span>
          </button>
          <input
            bind:this={importInputEl}
            type="file"
            accept=".json,application/json"
            onchange={handleImportFileChange}
            class="hidden"
            aria-hidden="true"
            tabindex="-1"
          />
        </div>
      </div>

      <!-- Danger Zone: Delete All Prompts -->
      <div class="bg-error-container/30 border border-error/20 rounded-lg p-4 flex flex-col gap-3 mt-1">
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div class="flex flex-col gap-1 min-w-0">
            <div class="flex items-center gap-1.5">
              <Icon name="warning" class="text-[18px] text-error" />
              <span class="text-label-md font-semibold text-on-error-container">Danger Zone · Delete All Prompts</span>
            </div>
            <p class="text-body-sm text-on-surface-variant m-0">
              Permanently remove all {promptCount} {promptCount === 1 ? 'prompt' : 'prompts'} stored in your browser's IndexedDB, including starter examples. Your active workspace editor and settings will not be cleared.
            </p>
          </div>
          <button
            type="button"
            disabled={promptCount === 0}
            onclick={() => (deleteAllModalOpen = true)}
            class="text-label-md font-medium bg-error hover:bg-on-error-container text-on-error px-3.5 py-2 rounded-lg shrink-0 self-start transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Delete All Prompts
          </button>
        </div>
        <span class="font-mono text-code-sm text-on-error-container">
          This action cannot be undone. Deleted examples will not return on reload.
        </span>
      </div>
    </div>
  </section>
</div>

<ConfirmModal
  open={deleteAllModalOpen}
  title={`Delete all ${promptCount} ${promptCount === 1 ? 'prompt' : 'prompts'}?`}
  message={`You are about to permanently delete ${promptCount} ${promptCount === 1 ? 'prompt' : 'prompts'} from your local library (including any examples). Your current workspace editor and settings will remain untouched.`}
  confirmLabel="Delete All Prompts"
  destructive={true}
  requireConfirmText="DELETE"
  busy={deletingAll}
  onConfirm={handleConfirmDeleteAll}
  onCancel={() => (deleteAllModalOpen = false)}
/>
