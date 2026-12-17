export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  /** Optional button, e.g. Undo. Clicking it runs the action and dismisses the toast. */
  action?: ToastAction;
}

class ToastStore {
  items = $state<ToastItem[]>([]);
  lastAnnouncement = $state('');

  push(message: string, tone: ToastTone = 'info', durationMs = 4500, action?: ToastAction): string {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.items = [...this.items, { id, message, tone, action }];
    this.announce(message);

    if (durationMs > 0) {
      setTimeout(() => {
        this.dismiss(id);
      }, durationMs);
    }
    return id;
  }

  dismiss(id: string): void {
    this.items = this.items.filter((t) => t.id !== id);
  }

  announce(message: string): void {
    if (typeof document !== 'undefined') {
      const doc = document as Document & {
        ariaNotify?: (text: string, options?: { priority?: 'normal' | 'high' }) => void;
      };
      if (typeof doc.ariaNotify === 'function') {
        doc.ariaNotify(message);
        return;
      }
    }
    // Fallback for browsers without ariaNotify(): update pre-populated live region
    this.lastAnnouncement = '';
    queueMicrotask(() => {
      this.lastAnnouncement = message;
    });
  }
}

export const toastStore = new ToastStore();
