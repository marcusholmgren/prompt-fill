<script lang="ts">
  import Icon from './Icon.svelte';
  interface Props {
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
    requireConfirmText?: string;
    busy?: boolean;
    onConfirm: () => void | Promise<void>;
    onCancel: () => void;
  }

  let {
    open,
    title,
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    destructive = false,
    requireConfirmText = '',
    busy = false,
    onConfirm,
    onCancel,
  }: Props = $props();

  let dialogEl: HTMLDialogElement | undefined;
  let typedText = $state('');

  const headingId = `confirm-dialog-title-${Math.random().toString(36).slice(2, 8)}`;
  const descId = `confirm-dialog-desc-${Math.random().toString(36).slice(2, 8)}`;
  const inputId = `confirm-dialog-input-${Math.random().toString(36).slice(2, 8)}`;

  let canConfirm = $derived(
    !busy &&
      (!requireConfirmText || typedText.trim() === requireConfirmText)
  );

  $effect(() => {
    if (!dialogEl) return;
    if (open) {
      typedText = '';
      if (!dialogEl.open) {
        dialogEl.showModal();
      }
    } else if (dialogEl.open) {
      dialogEl.close();
    }
  });

  function handleClose() {
    if (dialogEl) {
      dialogEl.returnValue = '';
    }
    if (open) {
      onCancel();
    }
  }

  async function handleConfirmClick() {
    if (!canConfirm) return;
    try {
      await onConfirm();
    } catch {
      // Callers surface their own errors; never leak an unhandled rejection
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  aria-labelledby={headingId}
  aria-describedby={descId}
  onclose={handleClose}
  class="m-auto p-0 bg-transparent border-0 max-w-md w-[calc(100%-2rem)] rounded-xl shadow-xl backdrop:bg-on-surface/35 backdrop:backdrop-blur-[2px]"
>
  <div class="bg-surface-container-lowest rounded-xl p-6 flex flex-col gap-4 text-on-surface">
    <div class="flex items-start gap-3">
      <div
        class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 {destructive
          ? 'bg-error-container text-on-error-container'
          : 'bg-primary-fixed text-primary'}"
        aria-hidden="true"
      >
        <Icon name={destructive ? 'warning' : 'help'} class="text-[20px]" />
      </div>
      <div class="flex flex-col gap-1 min-w-0">
        <h1 id={headingId} class="text-headline-sm font-semibold text-on-surface m-0">
          {title}
        </h1>
        <p id={descId} class="text-body-md text-on-surface-variant m-0">
          {message}
        </p>
      </div>
    </div>

    {#if requireConfirmText}
      <div class="flex flex-col gap-1.5 bg-surface-container-low p-3 rounded-lg">
        <label for={inputId} class="text-label-md font-medium text-on-surface">
          Type <code class="font-mono font-semibold text-error bg-error-container/50 px-1.5 py-0.5 rounded">{requireConfirmText}</code> to confirm
        </label>
        <input
          id={inputId}
          type="text"
          bind:value={typedText}
          placeholder={requireConfirmText}
          autocomplete="off"
          spellcheck={false}
          class="w-full font-mono text-code-md text-on-surface bg-surface-container-lowest border border-outline-variant/60 rounded-lg px-3 py-1.5 focus:border-error"
        />
      </div>
    {/if}

    <div class="flex items-center justify-end gap-2 pt-1">
      <!-- svelte-ignore a11y_autofocus -->
      <button
        type="button"
        autofocus
        disabled={busy}
        onclick={onCancel}
        class="text-label-md font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low px-3.5 py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
      >
        {cancelLabel}
      </button>
      <button
        type="button"
        disabled={!canConfirm}
        onclick={handleConfirmClick}
        class="text-label-md font-medium px-4 py-2 rounded-lg transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed {destructive
          ? 'bg-error hover:bg-on-error-container text-on-error'
          : 'bg-primary-container hover:bg-primary text-on-primary'}"
      >
        {busy ? 'Working...' : confirmLabel}
      </button>
    </div>
  </div>
</dialog>
