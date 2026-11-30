<script lang="ts">
  import Icon from './Icon.svelte';
  import type { RenderedSegment, TemplateError } from '../template';

  interface Props {
    renderedSegments: RenderedSegment[];
    charCount: number;
    tokenCount: number;
    missingCount: number;
    syntaxError: TemplateError | null;
    copied: boolean;
    /** True while the template has a syntax error (preview is stale). */
    copyDisabled?: boolean;
    onCopy: () => void;
  }

  let {
    renderedSegments,
    charCount,
    tokenCount,
    missingCount,
    syntaxError,
    copied,
    copyDisabled = false,
    onCopy,
  }: Props = $props();
</script>

<section class="flex flex-col h-full bg-surface-container-lowest rounded-xl overflow-hidden shadow-sm relative min-h-0">
  <!-- Header -->
  <div class="px-5 py-3 bg-surface-container-low flex items-center justify-between select-none shrink-0 gap-2 flex-wrap">
    <div class="flex items-center gap-2.5">
      <Icon name="preview" class="text-[18px] text-primary" />
      <h2 class="font-mono text-code-sm font-semibold tracking-wider text-secondary uppercase m-0">
        Compiled Output
      </h2>
      {#if syntaxError}
        <span class="inline-flex items-center gap-1.5 bg-tertiary-fixed px-2 py-0.5 rounded text-on-tertiary-fixed font-mono text-code-sm">
          <Icon name="pause_circle" class="text-[13px]" />
          Last Valid Preview (Line {syntaxError.line})
        </span>
      {:else}
        <span class="inline-flex items-center gap-1.5 bg-surface-container-lowest px-2 py-0.5 rounded text-on-surface font-mono text-code-sm">
          <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          Live Sync
        </span>
      {/if}
    </div>

    <!-- Live Stats -->
    <div
      class="flex items-center gap-2 font-mono text-code-sm text-on-surface-variant bg-surface-container-lowest px-3 py-1 rounded shadow-sm shrink-0"
      aria-live="polite"
    >
      <span>{charCount} chars</span>
      <span class="text-outline-variant">·</span>
      <span>~{tokenCount} tokens</span>
    </div>
  </div>

  <!-- Rendered Live Output Display -->
  <div class="p-6 pb-20 font-mono text-code-md text-on-surface bg-surface-container-lowest overflow-y-auto flex-1 select-text flex flex-col justify-between">
    <div class="whitespace-pre-wrap leading-relaxed break-words">
      {#each renderedSegments as seg}
        {#if seg.type === 'text'}
          {seg.text}
        {:else if seg.type === 'filled'}
          {#if seg.multiline}
            <span class="text-on-surface font-mono bg-surface-container px-2.5 py-1.5 rounded block mt-1 whitespace-pre-wrap shadow-sm">{seg.text}</span>
          {:else}
            <span class="text-on-surface font-semibold bg-surface-container px-1.5 py-0.5 rounded shadow-sm">{seg.text}</span>
          {/if}
        {:else}
          <span
            class="bg-tertiary-fixed text-on-tertiary-fixed font-semibold {seg.multiline
              ? 'px-2.5 py-1 rounded-md inline-flex items-center gap-1.5'
              : 'px-2 py-0.5 rounded-full inline-flex items-center gap-1'} shadow-sm font-mono text-code-sm align-baseline"
          >
            <Icon name="warning" class="text-[12px]" />
            {seg.text}
          </span>
        {/if}
      {/each}
    </div>

    <!-- Alert / Status Notice Bar -->
    {#if missingCount > 0}
      <div
        role="status"
        class="mt-8 bg-tertiary-fixed/30 text-on-tertiary-fixed rounded-lg p-3 pr-36 flex items-center justify-between gap-3"
      >
        <div class="flex items-center gap-2">
          <Icon name="info" class="text-tertiary text-[18px] shrink-0" />
          <span class="font-sans text-body-sm text-on-surface">
            {missingCount} {missingCount === 1 ? 'placeholder is still unresolved' : 'placeholders are still unresolved'} before this prompt is complete.
          </span>
        </div>
        <span class="font-mono text-code-sm font-semibold text-tertiary uppercase shrink-0 hidden sm:inline">
          Draft State
        </span>
      </div>
    {/if}
  </div>

  <!-- Floating Quick Copy Trigger Button -->
  <div class="absolute bottom-5 right-5 flex items-center gap-2">
    <button
      type="button"
      onclick={onCopy}
      disabled={copyDisabled}
      title={copyDisabled ? 'Fix the template syntax error before copying' : undefined}
      class="bg-primary hover:bg-primary-container text-on-primary text-label-md font-medium px-4 py-2 rounded-lg shadow-md flex items-center gap-2 cursor-pointer transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-primary disabled:active:scale-100"
    >
      <Icon name={copied ? 'check' : 'content_copy'} class="text-[16px]" />
      <span>{copied ? 'Copied!' : 'Copy Prompt'}</span>
    </button>
  </div>
</section>
