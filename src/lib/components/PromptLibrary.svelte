<script lang="ts">
  import type { PromptRecord } from '../db';
  import { downloadPromptMarkdown } from '../downloads';
  import { detectSyntaxMode } from '../promptEngine';
  import { libraryStore } from '../stores/library.svelte';
  import { toastStore } from '../stores/toast.svelte';
  import { compileTemplate, type SyntaxMode } from '../template';
  import ConfirmModal from './ConfirmModal.svelte';
  import PromptFormModal from './PromptFormModal.svelte';

  interface Props {
    includeMarkdownMetadata: boolean;
    onOpenInWorkspace: (prompt: PromptRecord, mode: SyntaxMode) => void;
    onSaveWorkspacePrompt?: () => void;
  }

  let {
    includeMarkdownMetadata,
    onOpenInWorkspace,
    onSaveWorkspacePrompt,
  }: Props = $props();

  let searchQuery = $state('');
  let sourceFilter = $state<'all' | 'custom' | 'example'>('all');
  let activeTag = $state<string | null>(null);
  let tagFilteredIds = $state<Set<string> | null>(null);

  let formModalOpen = $state(false);
  let formModalMode = $state<'create' | 'edit'>('create');
  let editingPrompt = $state<PromptRecord | null>(null);

  let pendingDelete = $state<PromptRecord | null>(null);
  let deleting = $state(false);

  let allTags = $derived.by(() => {
    const tagSet = new Set<string>();
    for (const p of libraryStore.prompts) {
      for (const t of p.tags) {
        tagSet.add(t);
      }
    }
    return Array.from(tagSet).sort();
  });

  // Query IndexedDB's `tags` multi-entry index whenever activeTag or prompts change
  $effect(() => {
    const tag = activeTag;
    // Track prompts length/ids so tag index query refreshes after mutations
    const _version = libraryStore.prompts.length;
    void _version;

    if (!tag) {
      tagFilteredIds = null;
      return;
    }

    let cancelled = false;
    libraryStore.queryByTag(tag).then((matches) => {
      if (!cancelled) {
        tagFilteredIds = new Set(matches.map((m) => m.id));
      }
    }).catch(() => {
      if (!cancelled) {
        tagFilteredIds = new Set();
      }
    });

    return () => {
      cancelled = true;
    };
  });

  let filteredPrompts = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    return libraryStore.prompts.filter((p) => {
      if (sourceFilter === 'custom' && p.isExample) return false;
      if (sourceFilter === 'example' && !p.isExample) return false;
      if (tagFilteredIds !== null && !tagFilteredIds.has(p.id)) return false;
      if (q && !p.title.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  function formatRelativeTime(iso: string): string {
    const diffMs = Date.now() - new Date(iso).getTime();
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `Modified ${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Modified ${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'Modified yesterday';
    return `Modified ${days}d ago`;
  }

  function openCreateModal() {
    formModalMode = 'create';
    editingPrompt = null;
    formModalOpen = true;
  }

  function openEditModal(prompt: PromptRecord) {
    formModalMode = 'edit';
    editingPrompt = prompt;
    formModalOpen = true;
  }

  async function handleFormSave(data: { title: string; body: string; tags: string[] }) {
    if (formModalMode === 'edit' && editingPrompt) {
      await libraryStore.update(editingPrompt.id, data);
      toastStore.push(`Updated "${data.title}".`, 'success');
    } else {
      await libraryStore.create(data);
      toastStore.push(`Saved "${data.title}" to library.`, 'success');
    }
    formModalOpen = false;
    editingPrompt = null;
  }

  async function handleDuplicate(prompt: PromptRecord) {
    const copy = await libraryStore.duplicate(prompt.id);
    toastStore.push(`Duplicated as "${copy.title}".`, 'success');
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    deleting = true;
    try {
      const title = pendingDelete.title;
      await libraryStore.remove(pendingDelete.id);
      pendingDelete = null;
      toastStore.push(`Deleted "${title}".`, 'info');
    } finally {
      deleting = false;
    }
  }

  function toggleTag(tag: string) {
    activeTag = activeTag === tag ? null : tag;
  }

  function clearFilters() {
    searchQuery = '';
    sourceFilter = 'all';
    activeTag = null;
  }
</script>

<div class="flex flex-col w-full px-6 py-6 gap-5 max-w-7xl mx-auto">
  <!-- Header Row -->
  <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
    <div class="flex flex-col gap-1 min-w-0">
      <div class="flex items-center gap-2.5 flex-wrap">
        <h1 class="text-headline-lg font-semibold text-on-surface m-0">Prompt Library</h1>
        <span class="font-mono text-code-sm bg-primary-fixed text-on-primary-fixed px-2.5 py-0.5 rounded-full font-medium">
          {libraryStore.prompts.length} {libraryStore.prompts.length === 1 ? 'Template' : 'Templates'}
        </span>
      </div>
      <p class="text-body-md text-on-surface-variant m-0">
        Manage, export as Markdown (.md), and save prompt templates locally in browser IndexedDB.
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-2.5">
      <div class="relative flex items-center bg-surface-container-lowest rounded-lg shadow-sm px-3 h-9 w-64 border border-outline-variant/30">
        <span class="material-symbols-outlined text-[16px] text-secondary mr-1.5" aria-hidden="true">search</span>
        <input
          type="search"
          bind:value={searchQuery}
          aria-label="Search prompts by title"
          placeholder="Search templates by title..."
          class="w-full bg-transparent text-body-sm text-on-surface placeholder:text-secondary focus:outline-none"
        />
      </div>

      <div class="flex items-center bg-surface-container-low p-0.5 rounded-lg" role="group" aria-label="Filter by source">
        <button
          type="button"
          aria-pressed={sourceFilter === 'all'}
          onclick={() => (sourceFilter = 'all')}
          class="text-label-md px-3 py-1.5 rounded-md transition-all cursor-pointer {sourceFilter === 'all'
            ? 'bg-surface-container-lowest text-primary shadow-sm font-medium'
            : 'text-on-surface-variant hover:text-on-surface'}"
        >
          All
        </button>
        <button
          type="button"
          aria-pressed={sourceFilter === 'custom'}
          onclick={() => (sourceFilter = 'custom')}
          class="text-label-md px-3 py-1.5 rounded-md transition-all cursor-pointer {sourceFilter === 'custom'
            ? 'bg-surface-container-lowest text-primary shadow-sm font-medium'
            : 'text-on-surface-variant hover:text-on-surface'}"
        >
          Custom
        </button>
        <button
          type="button"
          aria-pressed={sourceFilter === 'example'}
          onclick={() => (sourceFilter = 'example')}
          class="text-label-md px-3 py-1.5 rounded-md transition-all cursor-pointer {sourceFilter === 'example'
            ? 'bg-surface-container-lowest text-primary shadow-sm font-medium'
            : 'text-on-surface-variant hover:text-on-surface'}"
        >
          Examples
        </button>
      </div>

      <button
        type="button"
        onclick={openCreateModal}
        class="text-label-md font-medium bg-primary-container hover:bg-primary text-on-primary px-3.5 h-9 rounded-lg flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
      >
        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
        <span>Create prompt</span>
      </button>
    </div>
  </div>

  <!-- IndexedDB Status Banner -->
  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-container-low rounded-xl px-4 py-3">
    <div class="flex items-center gap-3">
      <div class="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center shrink-0" aria-hidden="true">
        <span class="material-symbols-outlined text-[18px] text-primary">database</span>
      </div>
      <div class="flex flex-col">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-label-md font-medium text-on-surface">Browser IndexedDB Active</span>
          <span class="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true"></span>
          <span class="font-mono text-code-sm text-primary">
            {libraryStore.prompts.length} {libraryStore.prompts.length === 1 ? 'local prompt saved' : 'local prompts saved'}
          </span>
        </div>
        <span class="text-body-sm text-on-surface-variant">
          Zero-latency offline persistence · All data stays local in your browser
        </span>
      </div>
    </div>

    {#if onSaveWorkspacePrompt}
      <button
        type="button"
        onclick={onSaveWorkspacePrompt}
        class="text-label-md font-medium bg-surface-container-lowest hover:bg-surface-container text-on-surface px-3 h-8 rounded-lg flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer self-start sm:self-auto"
      >
        <span class="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">bookmark_add</span>
        <span>Save Current Workspace</span>
      </button>
    {/if}
  </div>

  <!-- Tag Filter Chips -->
  {#if allTags.length > 0}
    <div class="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter by tag">
      <span class="text-label-sm font-medium text-secondary mr-1">Tags:</span>
      <button
        type="button"
        aria-pressed={activeTag === null}
        onclick={() => (activeTag = null)}
        class="font-mono text-code-sm px-2.5 py-1 rounded-full transition-colors cursor-pointer {activeTag === null
          ? 'bg-primary-container text-on-primary'
          : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'}"
      >
        All tags
      </button>
      {#each allTags as tag (tag)}
        <button
          type="button"
          aria-pressed={activeTag === tag}
          onclick={() => toggleTag(tag)}
          class="font-mono text-code-sm px-2.5 py-1 rounded-full transition-colors cursor-pointer {activeTag === tag
            ? 'bg-primary-container text-on-primary'
            : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'}"
        >
          #{tag}
        </button>
      {/each}
    </div>
  {/if}

  <!-- Content States -->
  {#if libraryStore.loading && !libraryStore.initialized}
    <div class="bg-surface-container-lowest rounded-xl p-10 text-center text-secondary shadow-sm">
      Loading prompt library...
    </div>
  {:else if libraryStore.prompts.length === 0}
    <div class="bg-surface-container-lowest rounded-xl p-12 text-center shadow-sm flex flex-col items-center gap-3">
      <div class="w-12 h-12 rounded-xl bg-surface-container-low flex items-center justify-center text-primary">
        <span class="material-symbols-outlined text-[26px]" aria-hidden="true">library_books</span>
      </div>
      <h2 class="text-headline-sm font-semibold text-on-surface m-0">Your prompt library is empty</h2>
      <p class="text-body-md text-secondary max-w-md m-0">
        Create your first reusable prompt template or save one directly from the workspace.
      </p>
      <button
        type="button"
        onclick={openCreateModal}
        class="mt-2 text-label-md font-medium bg-primary-container hover:bg-primary text-on-primary px-4 py-2 rounded-lg flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
      >
        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
        <span>Create prompt</span>
      </button>
    </div>
  {:else if filteredPrompts.length === 0}
    <div class="bg-surface-container-lowest rounded-xl p-10 text-center shadow-sm flex flex-col items-center gap-2.5">
      <span class="material-symbols-outlined text-[28px] text-outline-variant" aria-hidden="true">search_off</span>
      <p class="text-body-md font-medium text-on-surface m-0">No prompts match your current filter</p>
      <button
        type="button"
        onclick={clearFilters}
        class="text-label-md font-medium text-primary hover:underline cursor-pointer"
      >
        Clear search and tag filters
      </button>
    </div>
  {:else}
    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {#each filteredPrompts as prompt (prompt.id)}
        {@const mode = detectSyntaxMode(prompt.body) ?? 'jinja2'}
        {@const compiled = compileTemplate(prompt.body, mode)}
        <article
          class="bg-surface-container-lowest rounded-xl shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between p-4 gap-3.5"
        >
          <div class="flex flex-col gap-3">
            <!-- Card Header -->
            <div class="flex items-start justify-between gap-2">
              <div class="flex flex-col gap-1.5 min-w-0">
                <h2 class="text-headline-sm font-semibold text-on-surface truncate m-0" title={prompt.title}>
                  {prompt.title}
                </h2>
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-mono text-code-sm bg-surface-container text-on-surface-variant px-2 py-0.5 rounded">
                    {mode === 'jinja2' ? 'Jinja2 {{var}}' : 'Python {var}'}
                  </span>
                  {#if prompt.isExample}
                    <span class="text-label-sm bg-secondary-container text-on-secondary-container px-2 py-0.5 rounded font-medium">
                      Example
                    </span>
                  {:else}
                    <span class="text-label-sm bg-primary-fixed text-on-primary-fixed px-2 py-0.5 rounded font-medium">
                      IndexedDB
                    </span>
                  {/if}
                  {#if !compiled.ok}
                    <span
                      class="inline-flex items-center gap-1 font-mono text-code-sm bg-tertiary-fixed text-on-tertiary-fixed px-2 py-0.5 rounded"
                      title={`Line ${compiled.error.line}: ${compiled.error.message}`}
                    >
                      <span class="material-symbols-outlined text-[12px]" aria-hidden="true">warning</span>
                      <span>Syntax L{compiled.error.line}</span>
                    </span>
                  {/if}
                </div>
              </div>

              <div class="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onclick={() => openEditModal(prompt)}
                  aria-label={`Edit ${prompt.title}`}
                  title="Edit prompt"
                  class="text-secondary hover:text-primary p-1 rounded-md hover:bg-surface-container-low transition-colors cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[17px]">edit</span>
                </button>
                <button
                  type="button"
                  onclick={() => handleDuplicate(prompt)}
                  aria-label={`Duplicate ${prompt.title}`}
                  title="Duplicate prompt"
                  class="text-secondary hover:text-primary p-1 rounded-md hover:bg-surface-container-low transition-colors cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[17px]">content_copy</span>
                </button>
                <button
                  type="button"
                  onclick={() => (pendingDelete = prompt)}
                  aria-label={`Delete ${prompt.title}`}
                  title="Delete prompt"
                  class="text-secondary hover:text-error p-1 rounded-md hover:bg-error-container/40 transition-colors cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[17px]">delete</span>
                </button>
              </div>
            </div>

            <!-- Body Preview -->
            <div class="bg-surface-container-low rounded-lg p-3 font-mono text-code-md text-on-surface overflow-hidden">
              <p class="line-clamp-4 leading-relaxed m-0 whitespace-pre-wrap break-words">
                {#each compiled.editorSegments as seg}
                  {#if seg.type === 'variable'}
                    <span class="bg-primary-fixed text-primary px-1 rounded">{seg.raw}</span>
                  {:else if seg.type === 'tag'}
                    <span class="bg-tertiary-fixed text-on-tertiary-fixed px-1 rounded">{seg.raw}</span>
                  {:else}
                    {seg.raw}
                  {/if}
                {/each}
              </p>
            </div>

            {#if prompt.tags.length > 0}
              <div class="flex flex-wrap gap-1">
                {#each prompt.tags as tag (tag)}
                  <button
                    type="button"
                    onclick={() => toggleTag(tag)}
                    class="font-mono text-code-sm px-2 py-0.5 rounded bg-surface-container-low hover:bg-primary-fixed text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
                  >
                    #{tag}
                  </button>
                {/each}
              </div>
            {/if}
          </div>

          <!-- Footer Meta & Actions -->
          <div class="flex flex-col gap-3">
            <div class="flex items-center justify-between text-on-surface-variant">
              <div class="flex items-center gap-1.5">
                <span class="material-symbols-outlined text-[15px]" aria-hidden="true">data_object</span>
                <span class="font-mono text-code-sm">
                  {compiled.ok
                    ? `${compiled.variables.length} ${compiled.variables.length === 1 ? 'variable' : 'variables'}`
                    : 'Syntax warning'}
                </span>
              </div>
              <span class="text-body-sm">{formatRelativeTime(prompt.updatedAt)}</span>
            </div>

            <div class="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onclick={() => onOpenInWorkspace(prompt, mode)}
                class="text-label-md font-medium text-primary hover:text-on-primary-fixed-variant bg-primary-fixed/60 hover:bg-primary-fixed px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">open_in_new</span>
                <span>Open in Workspace</span>
              </button>

              <button
                type="button"
                onclick={() => downloadPromptMarkdown(prompt, includeMarkdownMetadata)}
                class="text-label-md font-medium text-on-surface-variant hover:text-on-surface bg-surface-container-low hover:bg-surface-container px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">download</span>
                <span>Download .md</span>
              </button>
            </div>
          </div>
        </article>
      {/each}
    </div>
  {/if}
</div>

<PromptFormModal
  open={formModalOpen}
  mode={formModalMode}
  initialPrompt={editingPrompt}
  onSave={handleFormSave}
  onCancel={() => {
    formModalOpen = false;
    editingPrompt = null;
  }}
/>

<ConfirmModal
  open={pendingDelete !== null}
  title={pendingDelete ? `Delete "${pendingDelete.title}"?` : 'Delete prompt?'}
  message="This permanently removes the prompt from your browser's IndexedDB storage. This action cannot be undone."
  confirmLabel="Delete Prompt"
  destructive={true}
  busy={deleting}
  onConfirm={handleConfirmDelete}
  onCancel={() => (pendingDelete = null)}
/>
