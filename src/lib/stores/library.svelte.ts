import {
  createPrompt,
  deleteAllPrompts,
  deletePrompt,
  duplicatePrompt,
  exportAllPrompts,
  importPrompts,
  isQuotaExceededError,
  isStoragePersisted,
  listPrompts,
  requestPersistentStorage,
  seedExamplesIfNeeded,
  updatePrompt,
  type ImportResult,
  type PromptExportPayload,
  type PromptInput,
  type PromptRecord,
  type PromptUpdate,
} from '../db';
import type { SyntaxMode } from '../template';
import { toastStore } from './toast.svelte';

const CHANNEL_NAME = 'promptfill-library';

class LibraryStore {
  prompts = $state<PromptRecord[]>([]);
  loading = $state(false);
  initialized = $state(false);
  error = $state<string | null>(null);
  isPersisted = $state(false);

  private channel: BroadcastChannel | null = null;
  private persistRequested = false;

  private handleFailure(err: unknown, fallbackMessage: string): never {
    if (isQuotaExceededError(err)) {
      const msg = 'Browser storage quota exceeded. Export or delete old prompts to free space.';
      this.error = msg;
      toastStore.push(msg, 'error', 6500);
    } else {
      const msg = err instanceof Error ? err.message : fallbackMessage;
      this.error = msg;
      toastStore.push(msg, 'error', 5500);
    }
    throw err;
  }

  /** Tell other open tabs to reload the library after a successful write. */
  private broadcastChange(): void {
    try {
      this.channel?.postMessage({ type: 'changed' });
    } catch {
      // Channel closed; other tabs will catch up on their next refresh
    }
  }

  private listenForOtherTabs(): void {
    if (this.channel || typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'changed') {
        this.refresh().catch(() => {
          // refresh() already surfaced a toast
        });
      }
    };
  }

  /**
   * Ask for persistent storage once, after the user has saved something worth
   * keeping. Doing this on page load triggers a permission prompt in Firefox.
   */
  private async ensurePersistence(): Promise<void> {
    if (this.isPersisted || this.persistRequested) return;
    this.persistRequested = true;
    this.isPersisted = await requestPersistentStorage();
  }

  async requestPersistence(): Promise<boolean> {
    this.persistRequested = true;
    this.isPersisted = await requestPersistentStorage();
    return this.isPersisted;
  }

  async init(): Promise<void> {
    if (this.initialized || typeof indexedDB === 'undefined') return;
    this.loading = true;
    this.error = null;
    try {
      this.isPersisted = await isStoragePersisted();
      await seedExamplesIfNeeded();
      this.prompts = await listPrompts();
      this.initialized = true;
      this.listenForOtherTabs();
    } catch (err) {
      this.handleFailure(err, 'Failed to load prompt library from IndexedDB.');
    } finally {
      this.loading = false;
    }
  }

  async refresh(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      this.prompts = await listPrompts();
    } catch (err) {
      this.handleFailure(err, 'Failed to refresh prompt library.');
    }
  }

  async create(input: PromptInput): Promise<PromptRecord> {
    try {
      const created = await createPrompt(input);
      // Update in-memory list only after successful transaction
      this.prompts = [created, ...this.prompts];
      this.broadcastChange();
      void this.ensurePersistence();
      return created;
    } catch (err) {
      this.handleFailure(err, 'Failed to save prompt.');
    }
  }

  async update(id: string, updates: PromptUpdate): Promise<PromptRecord> {
    try {
      const updated = await updatePrompt(id, updates);
      this.prompts = [updated, ...this.prompts.filter((p) => p.id !== id)];
      this.broadcastChange();
      return updated;
    } catch (err) {
      this.handleFailure(err, 'Failed to update prompt.');
    }
  }

  async duplicate(id: string): Promise<PromptRecord> {
    try {
      const copy = await duplicatePrompt(id);
      this.prompts = [copy, ...this.prompts];
      this.broadcastChange();
      return copy;
    } catch (err) {
      this.handleFailure(err, 'Failed to duplicate prompt.');
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await deletePrompt(id);
      this.prompts = this.prompts.filter((p) => p.id !== id);
      this.broadcastChange();
    } catch (err) {
      this.handleFailure(err, 'Failed to delete prompt.');
    }
  }

  async exportAll(): Promise<PromptExportPayload> {
    try {
      return await exportAllPrompts();
    } catch (err) {
      this.handleFailure(err, 'Failed to export prompts.');
    }
  }

  async importArchive(raw: unknown, fallbackMode: SyntaxMode = 'jinja2'): Promise<Omit<ImportResult, 'prompts'>> {
    try {
      const { prompts, ...counts } = await importPrompts(raw, fallbackMode);
      this.prompts = prompts;
      this.broadcastChange();
      void this.ensurePersistence();
      return counts;
    } catch (err) {
      this.handleFailure(err, 'Failed to import prompts.');
    }
  }

  async deleteAll(): Promise<void> {
    try {
      await deleteAllPrompts();
      this.prompts = [];
      this.broadcastChange();
    } catch (err) {
      this.handleFailure(err, 'Failed to delete all prompts.');
    }
  }
}

export const libraryStore = new LibraryStore();
