<script lang="ts">
  import Icon from './Icon.svelte';
  import { isMultilineVariable, type VariableRole } from '../template';

  interface Props {
    variables: string[];
    /** How each variable is used; missing entries are treated as plain values. */
    variableRoles?: Record<string, VariableRole>;
    values: Record<string, string>;
    onUpdateValue: (name: string, value: string) => void;
    onReset: () => void;
    onUndoReset: () => void;
    canUndoReset: boolean;
  }

  let {
    variables,
    variableRoles = {},
    values,
    onUpdateValue,
    onReset,
    onUndoReset,
    canUndoReset,
  }: Props = $props();

  function getPlaceholder(name: string, multiline: boolean, role: VariableRole): string {
    if (role === 'iterable') return 'One item per line, or comma-separated...';
    if (name === 'role') return 'Enter role definition...';
    if (name === 'language') return 'e.g. Python, Go, Rust, TypeScript...';
    if (name === 'output_format') return 'e.g. Markdown table with CVE severity...';
    if (multiline) return `Paste ${name.replace(/_/g, ' ')} here...`;
    return `Enter ${name.replace(/_/g, ' ')}...`;
  }
</script>

<section class="flex-1 flex flex-col bg-surface-container-lowest rounded-xl overflow-hidden shadow-sm min-h-0">
  <!-- Header -->
  <div class="px-4 py-3 bg-surface-container-low flex items-center justify-between select-none shrink-0">
    <div class="flex items-center gap-2">
      <Icon name="tune" class="text-[16px] text-on-surface-variant" />
      <h2 class="font-mono text-code-sm font-semibold tracking-wider text-secondary uppercase m-0">
        Variables
      </h2>
    </div>
    <div class="flex items-center gap-2">
      {#if canUndoReset}
        <button
          type="button"
          onclick={onUndoReset}
          class="text-label-sm font-medium text-primary hover:underline px-2 py-0.5 rounded transition-colors cursor-pointer"
        >
          Undo
        </button>
      {:else}
        <button
          type="button"
          onclick={onReset}
          class="text-label-sm font-medium text-secondary hover:text-on-surface px-2 py-0.5 rounded transition-colors cursor-pointer"
        >
          Reset
        </button>
      {/if}
      <span class="bg-primary-fixed text-primary font-mono text-code-sm font-medium px-2 py-0.5 rounded-full">
        {variables.length} detected
      </span>
    </div>
  </div>

  <!-- Dynamic Form Fields -->
  <form
    class="p-4 overflow-y-auto space-y-3.5 flex-1 bg-surface-container-lowest"
    aria-label="Detected template variables"
    onsubmit={(e) => e.preventDefault()}
  >
    {#if variables.length === 0}
      <div class="h-full flex flex-col items-center justify-center text-center py-8 text-secondary">
        <Icon name="data_object" class="text-[28px] text-outline-variant mb-2" />
        <p class="text-body-sm font-medium text-on-surface-variant">No variables detected</p>
        <p class="text-label-sm text-secondary mt-1 max-w-xs">
          Add placeholders in your template above to generate input fields automatically.
        </p>
      </div>
    {:else}
      {#each variables as name (name)}
        {@const val = values[name] ?? ''}
        {@const isFilled = val.trim().length > 0}
        {@const role = variableRoles[name] ?? 'value'}
        {@const isCondition = role === 'condition'}
        {@const multiline = role === 'iterable' || isMultilineVariable(name)}
        {@const fieldId = `var-${name}`}
        {#if isCondition}
          <!-- Only tested by {% if %}: empty is a valid "off" state, never "missing" -->
          <div class="flex items-center justify-between gap-2">
            <label for={fieldId} class="flex items-center gap-2 cursor-pointer">
              <input
                id={fieldId}
                name={name}
                type="checkbox"
                checked={isFilled}
                onchange={(e) => onUpdateValue(name, e.currentTarget.checked ? 'true' : '')}
                class="w-4 h-4 accent-primary-container cursor-pointer"
              />
              <span class="font-mono text-code-sm px-2 py-0.5 rounded font-medium bg-surface-container text-on-surface-variant">
                {name}
              </span>
              <span class="font-mono text-code-sm text-secondary">Condition</span>
            </label>
            <span class="text-label-sm text-secondary">{isFilled ? 'On' : 'Off'}</span>
          </div>
        {:else}
        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <label for={fieldId} class="flex items-center gap-2 cursor-pointer">
              <span
                class="font-mono text-code-sm px-2 py-0.5 rounded font-medium {isFilled
                  ? 'bg-surface-container text-on-surface-variant'
                  : 'bg-tertiary-fixed text-on-tertiary-fixed'}"
              >
                {name}
              </span>
              <span
                class="font-mono text-code-sm {isFilled
                  ? 'text-secondary'
                  : 'text-tertiary-container font-medium'}"
              >
                {role === 'iterable' ? 'List' : multiline ? 'Multi-line' : isFilled ? 'string' : 'Required'}
              </span>
            </label>

            {#if isFilled}
              <span class="text-label-sm text-secondary">Ready</span>
            {:else}
              <span class="text-label-sm text-tertiary font-medium flex items-center gap-1">
                <Icon name="warning" class="text-[13px]" />
                Missing
              </span>
            {/if}
          </div>

          {#if multiline}
            <textarea
              id={fieldId}
              name={name}
              rows={3}
              value={val}
              oninput={(e) => onUpdateValue(name, e.currentTarget.value)}
              placeholder={getPlaceholder(name, true, role)}
              spellcheck={false}
              class="auto-grow-textarea font-mono text-code-sm text-on-surface bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-2 shadow-sm transition-colors focus:bg-surface-container-low focus:border-primary-container"
            ></textarea>
          {:else}
            <input
              id={fieldId}
              name={name}
              type="text"
              value={val}
              oninput={(e) => onUpdateValue(name, e.currentTarget.value)}
              placeholder={getPlaceholder(name, false, role)}
              class="w-full font-sans text-body-md text-on-surface bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-3 py-1.5 shadow-sm transition-colors focus:bg-surface-container-low focus:border-primary-container"
            />
          {/if}
        </div>
        {/if}
      {/each}
    {/if}
  </form>
</section>
