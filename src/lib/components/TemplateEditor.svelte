<script lang="ts">
  import type { SyntaxMode, TemplateSegment } from '../promptEngine';

  interface Props {
    template: string;
    syntaxMode: SyntaxMode;
    segments: TemplateSegment[];
    variableCount: number;
  }

  let {
    template = $bindable(),
    syntaxMode,
    segments,
    variableCount,
  }: Props = $props();

  let lineNumbers = $derived.by(() => {
    const count = Math.max(1, template.split('\n').length);
    return Array.from({ length: count }, (_, i) => String(i + 1).padStart(2, '0'));
  });
</script>

<section class="flex-1 flex flex-col bg-surface-container-lowest rounded-xl overflow-hidden shadow-sm min-h-0">
  <!-- Header -->
  <div class="px-4 py-3 bg-surface-container-low flex items-center justify-between select-none shrink-0">
    <div class="flex items-center gap-2">
      <span class="material-symbols-outlined text-[15px] text-on-surface-variant">terminal</span>
      <h2 class="font-mono text-code-sm font-semibold tracking-wider text-secondary uppercase m-0">
        Prompt Template
      </h2>
    </div>
    <div class="flex items-center gap-1.5 font-mono text-code-sm text-on-surface-variant bg-surface-container-lowest px-2 py-0.5 rounded shadow-sm">
      <span>Syntax:</span>
      <span class="text-primary font-medium">
        {syntaxMode === 'jinja2' ? '{{variable}}' : '{variable}'}
      </span>
    </div>
  </div>

  <!-- Editor Workspace Canvas -->
  <div class="p-4 flex-1 overflow-y-auto bg-surface-container-lowest">
    <div class="flex items-start gap-3 min-h-full">
      <!-- Line numbers -->
      <div
        class="select-none flex flex-col text-right font-mono text-code-sm text-outline-variant pr-1 shrink-0"
        style="line-height: 1.5rem;"
        aria-hidden="true"
      >
        {#each lineNumbers as num (num)}
          <span>{num}</span>
        {/each}
      </div>

      <!-- Synchronized Highlighted Backdrop + Native Textarea -->
      <div class="relative flex-1 min-w-0 min-h-full">
        <pre
          aria-hidden="true"
          class="template-editor-layer m-0 p-0 text-on-surface pointer-events-none select-none min-h-[8rem]"
        >{#each segments as seg}{#if seg.type === 'variable'}<span class="template-token-highlight">{seg.raw}</span>{:else}{seg.raw}{/if}{/each}{#if template.endsWith('\n') || template.length === 0}{' '}{/if}</pre>

        <textarea
          bind:value={template}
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

  <!-- Editor Micro-Footer -->
  <div class="px-4 py-2 bg-surface-container-low flex items-center justify-between text-on-surface-variant font-mono text-code-sm shrink-0">
    <div class="flex items-center gap-2.5 flex-wrap">
      <span class="flex items-center gap-1.5">
        <span class="w-1.5 h-1.5 rounded-full bg-primary-container"></span>
        <span>{variableCount} {variableCount === 1 ? 'variable' : 'variables'} detected</span>
      </span>
      <span class="text-outline-variant">·</span>
      <span>UTF-8</span>
      <span class="text-outline-variant">·</span>
      <span>{syntaxMode === 'jinja2' ? 'Jinja2 syntax' : 'Python f-string'}</span>
    </div>
    <span class="text-secondary hidden sm:inline">Auto-saved</span>
  </div>
</section>
