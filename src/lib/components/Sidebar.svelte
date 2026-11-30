<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';
  export type NavSection = 'workspace' | 'library' | 'history' | 'settings';

  interface Props {
    activeSection: NavSection;
    onSelectSection: (section: NavSection) => void;
    variableCount: number;
    mobileOpen?: boolean;
  }

  let { activeSection, onSelectSection, variableCount, mobileOpen = false }: Props = $props();

  const navItems: Array<{ id: NavSection; label: string; icon: IconName }> = [
    { id: 'workspace', label: 'Prompt Workspace', icon: 'edit_note' },
    { id: 'library', label: 'Prompt Library', icon: 'dataset' },
    { id: 'history', label: 'History & Diffs', icon: 'history' },
    { id: 'settings', label: 'Settings', icon: 'settings' },
  ];
</script>

<aside
  class="fixed left-0 top-14 h-[calc(100vh-3.5rem)] w-60 bg-surface-container-lowest z-40 flex flex-col justify-between shadow-[0_1px_8px_rgba(0,0,0,0.04)] transition-transform duration-200 {mobileOpen
    ? 'translate-x-0'
    : '-translate-x-full lg:translate-x-0'}"
>
  <div class="flex flex-col gap-2 p-3">
    <div class="flex items-center justify-between px-1 py-1 text-on-surface-variant">
      <span class="text-label-sm uppercase tracking-wider font-semibold text-secondary">
        Workspaces
      </span>
      <span class="font-mono text-code-sm bg-surface-container-high px-1.5 py-0.5 rounded text-on-surface-variant">
        ⌘K
      </span>
    </div>

    <nav class="flex flex-col gap-1" aria-label="Workspace navigation">
      {#each navItems as item (item.id)}
        {@const isActive = activeSection === item.id}
        <button
          type="button"
          aria-current={isActive ? 'page' : undefined}
          onclick={() => onSelectSection(item.id)}
          class="flex items-center gap-2 px-2 py-1.5 rounded-lg transition-colors text-left w-full cursor-pointer {isActive
            ? 'bg-surface-container text-primary font-medium'
            : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}"
        >
          <Icon name={item.icon} class="text-[18px]" />
          <span class="text-body-sm">{item.label}</span>
        </button>
      {/each}
    </nav>
  </div>

  <div class="p-3 bg-surface-container-low m-2 rounded-lg flex items-center justify-between">
    <div class="flex items-center gap-2">
      <Icon name="info" class="text-[16px] text-tertiary-container" />
      <span class="font-mono text-code-sm text-on-surface-variant">
        {variableCount} {variableCount === 1 ? 'var' : 'vars'}
      </span>
    </div>
    <span class="font-mono text-code-sm text-secondary">Fast Parse</span>
  </div>
</aside>
