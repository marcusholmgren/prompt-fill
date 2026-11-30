<script lang="ts">
  import Icon from './Icon.svelte';
  import type { SyntaxMode } from '../promptEngine';

  interface Props {
    syntaxMode: SyntaxMode;
    onSyntaxChange: (mode: SyntaxMode) => void;
    onClearAll: () => void;
    onUndoClear: () => void;
    canUndoClear: boolean;
    onCopy: () => void;
    /** True while the template has a syntax error (preview is stale). */
    copyDisabled?: boolean;
    copied: boolean;
    onToggleMobileNav?: () => void;
  }

  let {
    syntaxMode,
    onSyntaxChange,
    onClearAll,
    onUndoClear,
    canUndoClear,
    onCopy,
    copyDisabled = false,
    copied,
    onToggleMobileNav,
  }: Props = $props();
</script>

<header
  class="fixed top-0 left-0 right-0 h-14 bg-surface-container-lowest z-50 flex items-center justify-between px-4 lg:px-5 shadow-[0_1px_8px_rgba(0,0,0,0.04)]"
>
  <div class="flex items-center gap-3">
    {#if onToggleMobileNav}
      <button
        type="button"
        onclick={onToggleMobileNav}
        class="lg:hidden p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container-low"
        aria-label="Toggle navigation"
      >
        <Icon name="menu" class="text-[20px]" />
      </button>
    {/if}
    <div class="flex items-center gap-2.5">
      <div
        class="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-primary-container flex items-center justify-center shadow-sm"
        aria-hidden="true"
      >
        <svg class="w-4.5 h-4.5 text-on-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 7V4h16v3" />
          <path d="M9 20h6" />
          <path d="M12 4v16" />
          <path d="M7 12h10" stroke-opacity="0.5" />
        </svg>
      </div>
      <span class="font-semibold text-headline-sm text-on-surface tracking-tight">PromptFill</span>
      <span class="font-mono text-code-sm bg-surface-container text-on-surface-variant px-2 py-0.5 rounded-full">
        v1.0
      </span>
    </div>
  </div>

  <div
    class="flex items-center gap-2 bg-surface-container-low px-2 py-1 rounded-lg"
    role="group"
    aria-label="Placeholder syntax mode"
  >
    <span class="text-label-sm font-medium text-secondary pr-1 hidden sm:inline">Syntax:</span>
    <div class="flex items-center gap-1">
      <button
        type="button"
        aria-pressed={syntaxMode === 'python'}
        onclick={() => onSyntaxChange('python')}
        class="font-mono text-code-sm px-2.5 py-1 rounded transition-all cursor-pointer {syntaxMode === 'python'
          ? 'bg-surface-container-lowest text-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)] font-semibold'
          : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'}"
      >
        Python {'{var}'}
      </button>
      <button
        type="button"
        aria-pressed={syntaxMode === 'jinja2'}
        onclick={() => onSyntaxChange('jinja2')}
        class="font-mono text-code-sm px-2.5 py-1 rounded transition-all cursor-pointer {syntaxMode === 'jinja2'
          ? 'bg-surface-container-lowest text-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)] font-semibold'
          : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'}"
      >
        Jinja2 {'{{var}}'}
      </button>
    </div>
  </div>

  <div class="flex items-center gap-2 sm:gap-3">
    {#if canUndoClear}
      <button
        type="button"
        onclick={onUndoClear}
        class="text-label-md font-medium text-primary bg-primary-fixed/70 hover:bg-primary-fixed px-3 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
      >
        <Icon name="undo" class="text-[15px]" />
        <span>Undo Clear</span>
      </button>
    {:else}
      <button
        type="button"
        onclick={onClearAll}
        class="text-label-md font-medium text-secondary hover:text-on-surface hover:bg-surface-container-low px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
      >
        Clear All
      </button>
    {/if}

    <button
      type="button"
      onclick={onCopy}
      disabled={copyDisabled}
      title={copyDisabled ? 'Fix the template syntax error before copying' : undefined}
      class="text-label-md font-medium bg-primary-container hover:bg-primary text-on-primary px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-primary-container"
    >
      <Icon name={copied ? 'check' : 'content_copy'} class="text-[16px]" />
      <span class="hidden sm:inline">{copied ? 'Copied!' : 'Copy Compiled Prompt'}</span>
      <span class="sm:hidden">{copied ? 'Copied!' : 'Copy'}</span>
    </button>

    <div
      class="w-8 h-8 rounded-full bg-primary hidden sm:flex items-center justify-center shrink-0"
      title="Local Workspace"
      aria-hidden="true"
    >
      <Icon name="person" class="text-on-primary text-[18px]" />
    </div>
  </div>
</header>
