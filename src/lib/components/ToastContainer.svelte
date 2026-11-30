<script lang="ts">
  import { toastStore, type ToastTone } from '../stores/toast.svelte';

  function toneClasses(tone: ToastTone): string {
    switch (tone) {
      case 'error':
        return 'bg-error-container text-on-error-container border border-error/25';
      case 'warning':
        return 'bg-tertiary-fixed text-on-tertiary-fixed border border-tertiary/20';
      case 'success':
        return 'bg-surface-container-lowest text-on-surface border border-primary/20';
      default:
        return 'bg-surface-container-lowest text-on-surface border border-outline-variant/40';
    }
  }

  function toneIcon(tone: ToastTone): string {
    switch (tone) {
      case 'error':
        return 'error';
      case 'warning':
        return 'warning';
      case 'success':
        return 'check_circle';
      default:
        return 'info';
    }
  }
</script>

<!-- Pre-populated screen reader live region fallback for browsers without ariaNotify() -->
<p class="sr-only">Screen reader notifications</p>
<div class="sr-only" aria-live="polite" aria-atomic="true">
  {toastStore.lastAnnouncement}
</div>

<div
  role="region"
  aria-label="Notifications"
  class="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
>
  {#each toastStore.items as item (item.id)}
    <div
      class="pointer-events-auto rounded-xl px-3.5 py-2.5 shadow-lg flex items-start justify-between gap-2.5 text-body-sm {toneClasses(item.tone)}"
    >
      <div class="flex items-start gap-2 min-w-0">
        <span class="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
          {toneIcon(item.tone)}
        </span>
        <span class="leading-snug break-words">{item.message}</span>
      </div>
      <button
        type="button"
        onclick={() => toastStore.dismiss(item.id)}
        aria-label="Dismiss notification"
        class="p-0.5 rounded hover:bg-on-surface/10 shrink-0 cursor-pointer"
      >
        <span class="material-symbols-outlined text-[16px]">close</span>
      </button>
    </div>
  {/each}
</div>
