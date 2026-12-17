<script lang="ts">
  import Icon from './Icon.svelte';
  import type { SyntaxMode } from '../template';

  export interface StarterSnippet {
    id: string;
    title: string;
    subtitle: string;
    mode: SyntaxMode;
    template: string;
    note?: string;
  }

  interface Props {
    open: boolean;
    onClose: () => void;
    onInsertSnippet: (template: string, mode: SyntaxMode) => void;
  }

  let { open, onClose, onInsertSnippet }: Props = $props();

  let dialogEl: HTMLDialogElement | undefined;
  let pressedOutside = false;

  const headingId = 'syntax-guide-title';

  const starterSnippets: StarterSnippet[] = [
    {
      id: 'python-summarizer',
      title: 'Example A · Concise Summarizer',
      subtitle: 'Python {var}',
      mode: 'python',
      template: `Summarize the following article for a {target_audience} audience in {tone} tone. Limit the summary to {max_bullets} bullet points.\n\nArticle text:\n{article_content}`,
    },
    {
      id: 'jinja2-json-extractor',
      title: 'Example B · Structured JSON Extractor',
      subtitle: 'Jinja2 {{var}}',
      mode: 'jinja2',
      template: `Extract entities from the {{source_text}} below and return valid JSON matching this schema:\n{"entities": [{"name": "string", "type": "{{entity_category}}"}]}`,
      note: 'Double braces {{var}} avoid colliding with the single { } braces in the JSON schema.',
    },
  ];

  $effect(() => {
    if (!dialogEl) return;
    if (open) {
      if (!dialogEl.open) {
        dialogEl.showModal();
      }
    } else if (dialogEl.open) {
      dialogEl.close();
    }
  });

  function isOutsideDialog(e: PointerEvent, dialog: HTMLDialogElement): boolean {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  }

  function handlePointerDown(e: PointerEvent) {
    if (!dialogEl) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;
    pressedOutside = isOutsideDialog(e, dialogEl);
  }

  function handlePointerUp(e: PointerEvent) {
    if (!dialogEl) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;
    if (pressedOutside && isOutsideDialog(e, dialogEl)) {
      dialogEl.close();
    }
    pressedOutside = false;
  }

  function handleClose() {
    if (dialogEl) {
      dialogEl.returnValue = '';
    }
    if (open) {
      onClose();
    }
  }

  function handleInsert(snippet: StarterSnippet) {
    onInsertSnippet(snippet.template, snippet.mode);
    onClose();
  }
</script>

<dialog
  bind:this={dialogEl}
  aria-labelledby={headingId}
  onclose={handleClose}
  onpointerdown={handlePointerDown}
  onpointerup={handlePointerUp}
  {...({ closedby: 'any' } as Record<string, unknown>)}
  class="syntax-guide-drawer fixed inset-y-0 right-0 left-auto m-0 ml-auto h-dvh max-h-dvh w-full max-w-xl p-0 bg-surface-container-lowest border-0 border-l border-outline-variant/40 shadow-2xl text-on-surface backdrop:bg-on-surface/30 backdrop:backdrop-blur-[2px]"
>
  <div class="flex flex-col h-full">
    <!-- Drawer Header -->
    <div class="flex items-center justify-between gap-3 px-6 py-4 border-b border-outline-variant/40 bg-surface-container-lowest shrink-0">
      <div class="flex items-center gap-2.5 min-w-0">
        <div
          class="w-8 h-8 rounded-lg bg-primary-container/10 text-primary-container flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <Icon name="library_books" class="text-[18px]" />
        </div>
        <div class="min-w-0">
          <h1 id={headingId} class="text-headline-sm font-semibold text-on-surface m-0">
            Syntax Cheat Sheet
          </h1>
          <p class="text-body-sm text-secondary m-0 truncate">
            Quick reference for Python {'{var}'} and Jinja2 {'{{var}}'} placeholders
          </p>
        </div>
      </div>

      <!-- svelte-ignore a11y_autofocus -->
      <button
        type="button"
        autofocus
        onclick={onClose}
        aria-label="Close Syntax Guide"
        class="w-8 h-8 rounded-lg border border-outline-variant/40 text-secondary hover:text-on-surface hover:bg-surface-container-low flex items-center justify-center transition-colors cursor-pointer shrink-0"
      >
        <span class="text-lg leading-none" aria-hidden="true">&times;</span>
      </button>
    </div>

    <!-- Drawer Body -->
    <div class="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-6 bg-background/40">
      <!-- Section 1: Syntax Comparison Table -->
      <section aria-labelledby="syntax-comparison-heading" class="flex flex-col gap-3">
        <div class="flex items-center gap-2">
          <span class="font-mono text-code-sm font-semibold text-primary-container bg-primary-container/10 px-2 py-0.5 rounded">
            01
          </span>
          <h2 id="syntax-comparison-heading" class="text-body-md font-semibold text-on-surface m-0">
            Syntax Comparison
          </h2>
        </div>

        <div class="bg-surface-container-lowest border border-outline-variant/40 rounded-xl overflow-hidden shadow-xs">
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-surface-container-low/70 border-b border-outline-variant/40">
                  <th scope="col" class="px-3.5 py-2.5 text-label-sm font-semibold text-secondary uppercase tracking-wider w-24">
                    Feature
                  </th>
                  <th scope="col" class="px-3.5 py-2.5 text-label-md font-semibold text-on-surface border-l border-outline-variant/40">
                    <span class="inline-flex items-center gap-1.5 flex-wrap">
                      <span>Python format</span>
                      <code class="font-mono text-code-sm bg-surface-container text-primary-container px-1.5 py-0.5 rounded">
                        {'{variable}'}
                      </code>
                    </span>
                  </th>
                  <th scope="col" class="px-3.5 py-2.5 text-label-md font-semibold text-on-surface border-l border-outline-variant/40">
                    <span class="inline-flex items-center gap-1.5 flex-wrap">
                      <span>Jinja2</span>
                      <code class="font-mono text-code-sm bg-primary-container/10 text-primary-container px-1.5 py-0.5 rounded">
                        {'{{variable}}'}
                      </code>
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-outline-variant/40 text-body-sm">
                <tr>
                  <th scope="row" class="px-3.5 py-2.5 font-medium text-secondary align-top">Pattern</th>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 align-top">
                    <div class="flex flex-wrap gap-1 font-mono text-code-sm">
                      <code class="bg-surface-container-low text-primary-container px-1.5 py-0.5 rounded">{'{role}'}</code>
                      <code class="bg-surface-container-low text-primary-container px-1.5 py-0.5 rounded">{'{user_input}'}</code>
                      <code class="bg-surface-container-low text-primary-container px-1.5 py-0.5 rounded">{'{context_1}'}</code>
                    </div>
                  </td>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 align-top">
                    <div class="flex flex-wrap gap-1 font-mono text-code-sm">
                      <code class="bg-surface-container-low text-primary-container px-1.5 py-0.5 rounded">{'{{role}}'}</code>
                      <code class="bg-surface-container-low text-primary-container px-1.5 py-0.5 rounded">{'{{ code_snippet }}'}</code>
                      <code class="bg-surface-container-low text-primary-container px-1.5 py-0.5 rounded">{'{{output_format}}'}</code>
                    </div>
                  </td>
                </tr>
                <tr>
                  <th scope="row" class="px-3.5 py-2.5 font-medium text-secondary align-top">Allowed characters</th>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 text-on-surface-variant align-top">
                    Letters, numbers, and underscores, not starting with a number (<code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">[a-zA-Z_][a-zA-Z0-9_]*</code>). No spaces inside braces.
                  </td>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 text-on-surface-variant align-top">
                    Same names, plus dotted paths like <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">user.name</code>, with optional whitespace padding inside <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">{'{{ }}'}</code>.
                  </td>
                </tr>
                <tr>
                  <th scope="row" class="px-3.5 py-2.5 font-medium text-secondary align-top">Also supported</th>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 text-on-surface-variant align-top">
                    Escaped braces <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">{'{{'}</code> and <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">{'}}'}</code>. No format specs or attribute access.
                  </td>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 text-on-surface-variant align-top">
                    <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">{'{% if %}'}</code> / <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">elif</code> / <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">else</code>, <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">{'{% for %}'}</code>, whitespace control <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">{'{%- -%}'}</code>, and filters <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">default</code>, <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">upper</code>, <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">lower</code>, <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">title</code>, <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">capitalize</code>, <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">trim</code>, <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">join</code>.
                  </td>
                </tr>
                <tr>
                  <th scope="row" class="px-3.5 py-2.5 font-medium text-secondary align-top">Best for</th>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 text-on-surface-variant align-top">
                    Simple, prose-only prompts and quick one-off templates.
                  </td>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 text-on-surface-variant align-top">
                    Structured prompts containing JSON schemas, code snippets, or CSS/HTML blocks where single <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">{'{ }'}</code> braces appear naturally.
                  </td>
                </tr>
                <tr>
                  <th scope="row" class="px-3.5 py-2.5 font-medium text-secondary align-top">Watch out for</th>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 text-on-surface-variant align-top">
                    Prompts containing literal JSON examples (e.g., <code class="font-mono text-code-sm bg-tertiary-fixed/60 text-on-tertiary-fixed px-1 rounded">{'{"key": "value"}'}</code>), which can collide with single braces.
                  </td>
                  <td class="px-3.5 py-2.5 border-l border-outline-variant/40 text-on-surface-variant align-top">
                    Single <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">{'{var}'}</code> tokens are treated as plain text unless you switch to Python mode.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- Section 2: Smart Form Field Rules -->
      <section aria-labelledby="form-rules-heading" class="flex flex-col gap-3">
        <div class="flex items-center gap-2">
          <span class="font-mono text-code-sm font-semibold text-primary-container bg-primary-container/10 px-2 py-0.5 rounded">
            02
          </span>
          <h2 id="form-rules-heading" class="text-body-md font-semibold text-on-surface m-0">
            Smart Form Field Rules
          </h2>
        </div>

        <div class="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-4 shadow-xs flex flex-col gap-3">
          <div class="flex items-start gap-3">
            <Icon name="content_copy" class="text-[18px] text-primary-container mt-0.5 shrink-0" />
            <div class="text-body-sm text-on-surface-variant">
              <strong class="text-on-surface font-semibold">Deduplication:</strong> Reusing
              <code class="font-mono text-code-sm bg-surface-container-low text-primary-container px-1 py-0.5 rounded">{'{{role}}'}</code>
              multiple times creates only one input field and populates every occurrence simultaneously.
            </div>
          </div>

          <div class="border-t border-outline-variant/40 pt-3 flex items-start gap-3">
            <Icon name="description" class="text-[18px] text-primary-container mt-0.5 shrink-0" />
            <div class="text-body-sm text-on-surface-variant">
              <strong class="text-on-surface font-semibold">Auto Multi-Line Inputs:</strong> Variable names containing
              <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">code</code>,
              <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">snippet</code>,
              <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">context</code>,
              <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">text</code>,
              <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">body</code>,
              <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">content</code>,
              <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">items</code>,
              <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">list</code>, or
              <code class="font-mono text-code-sm bg-surface-container-low px-1 rounded">diff</code>
              automatically render as multi-line textareas instead of single-line inputs.
            </div>
          </div>

          <div class="border-t border-outline-variant/40 pt-3 flex items-start gap-3">
            <Icon name="bookmark_add" class="text-[18px] text-primary-container mt-0.5 shrink-0" />
            <div class="text-body-sm text-on-surface-variant">
              <strong class="text-on-surface font-semibold">Preserved Values:</strong> Editing your template text keeps already-typed values intact as long as the variable name stays the same.
            </div>
          </div>
        </div>
      </section>

      <!-- Section 3: Interactive "Try an Example" Starter Snippets -->
      <section aria-labelledby="starter-snippets-heading" class="flex flex-col gap-3">
        <div class="flex items-center gap-2">
          <span class="font-mono text-code-sm font-semibold text-primary-container bg-primary-container/10 px-2 py-0.5 rounded">
            03
          </span>
          <h2 id="starter-snippets-heading" class="text-body-md font-semibold text-on-surface m-0">
            Try an Example
          </h2>
        </div>

        <div class="flex flex-col gap-3">
          {#each starterSnippets as snippet (snippet.id)}
            <article class="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-4 shadow-xs flex flex-col gap-3">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap">
                  <h3 class="text-body-md font-semibold text-on-surface m-0">{snippet.title}</h3>
                  <span class="font-mono text-code-sm bg-surface-container text-primary-container px-2 py-0.5 rounded font-medium">
                    {snippet.subtitle}
                  </span>
                </div>

                <button
                  type="button"
                  onclick={() => handleInsert(snippet)}
                  class="text-label-md font-medium bg-primary-container hover:bg-primary text-on-primary px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Icon name="open_in_new" class="text-[15px]" />
                  <span>Insert into Editor</span>
                </button>
              </div>

              <pre class="m-0 bg-surface-container-low border border-outline-variant/40 rounded-lg p-3 font-mono text-code-sm text-on-surface whitespace-pre-wrap break-words leading-relaxed">{snippet.template}</pre>

              {#if snippet.note}
                <p class="m-0 text-label-sm text-secondary flex items-center gap-1.5">
                  <Icon name="info" class="text-[14px] text-primary-container shrink-0" />
                  <span>{snippet.note}</span>
                </p>
              {/if}
            </article>
          {/each}
        </div>
      </section>
    </div>

    <!-- Drawer Footer -->
    <div class="px-6 py-3 border-t border-outline-variant/40 bg-surface-container-lowest flex items-center justify-between text-label-sm text-secondary shrink-0">
      <span>Press <kbd class="font-mono text-code-sm bg-surface-container-low border border-outline-variant/40 px-1.5 py-0.5 rounded text-on-surface">Esc</kbd> or click outside to close</span>
      <button
        type="button"
        onclick={onClose}
        class="text-label-md font-medium text-primary-container hover:underline cursor-pointer"
      >
        Done
      </button>
    </div>
  </div>
</dialog>
