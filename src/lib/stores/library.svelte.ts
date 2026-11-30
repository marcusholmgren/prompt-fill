import {
  createPrompt,
  deleteAllPrompts,
  deletePrompt,
  duplicatePrompt,
  exportAllPrompts,
  importPrompts,
  isQuotaExceededError,
  listPrompts,
  listPromptsByTag,
  requestPersistentStorage,
  seedExamplesIfNeeded,
  updatePrompt,
  type PromptExportPayload,
  type PromptInput,
  type PromptRecord,
} from '../db';
import { toastStore } from './toast.svelte';

class LibraryStore {
  prompts = $state<PromptRecord[]>([]);
  loading = $state(false);
  initialized = $state(false);
  error = $state<string | null>(null);
  isPersisted = $state(false);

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

  async init(): Promise<void> {
    if (this.initialized || typeof indexedDB === 'undefined') return;
    this.loading = true;
    this.error = null;
    try {
      this.isPersisted = await requestPersistentStorage();
      await seedExamplesIfNeeded();
      const loaded = await listPrompts();
      this.prompts = loaded;
      this.initialized = true;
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

  async queryByTag(tag: string): Promise<PromptRecord[]> {
    if (typeof indexedDB === 'undefined') return [];
    try {
      return await listPromptsByTag(tag);
    } catch (err) {
      this.handleFailure(err, 'Failed to filter prompts by tag.');
    }
  }

  async create(input: PromptInput): Promise<PromptRecord> {
    try {
      const created = await createPrompt(input);
      // Update in-memory list only after successful transaction
      this.prompts = [created, ...this.prompts];
      return created;
    } catch (err) {
      this.handleFailure(err, 'Failed to save prompt.');
    }
  }

  async update(id: string, updates: { title: string; body: string; tags: string[] }): Promise<PromptRecord> {
    try {
      const updated = await updatePrompt(id, updates);
      this.prompts = [updated, ...this.prompts.filter((p) => p.id !== id)];
      return updated;
    } catch (err) {
      this.handleFailure(err, 'Failed to update prompt.');
    }
  }

  async duplicate(id: string): Promise<PromptRecord> {
    try {
      const copy = await duplicatePrompt(id);
      this.prompts = [copy, ...this.prompts];
      return copy;
    } catch (err) {
      this.handleFailure(err, 'Failed to duplicate prompt.');
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await deletePrompt(id);
      this.prompts = this.prompts.filter((p) => p.id !== id);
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

  async importArchive(raw: unknown): Promise<number> {
    try {
      const { imported, prompts } = await importPrompts(raw);
      this.prompts = prompts;
      return imported;
    } catch (err) {
      this.handleFailure(err, 'Failed to import prompts.');
    }
  }

  async deleteAll(): Promise<void> {
    try {
      await deleteAllPrompts();
      this.prompts = [];
    } catch (err) {
      this.handleFailure(err, 'Failed to delete all prompts.');
    }
  }
}

export const libraryStore = new LibraryStore();
