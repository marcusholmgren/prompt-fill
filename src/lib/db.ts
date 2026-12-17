import { DEFAULT_TEMPLATE } from './workspaceState';
import { detectSyntaxMode, type SyntaxMode } from './template';

export const DB_NAME = 'promptfill';
/** v2: every prompt record stores its `syntaxMode`. */
export const DB_VERSION = 2;
export const PROMPTS_STORE = 'prompts';
export const META_STORE = 'meta';
export const MAX_TITLE_LENGTH = 120;

export interface PromptRecord {
  id: string;
  title: string;
  body: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  isExample: boolean;
  syntaxMode: SyntaxMode;
}

export interface PromptExportPayload {
  schemaVersion: number;
  exportedAt: string;
  prompts: PromptRecord[];
}

interface MetaEntry {
  key: string;
  value: unknown;
}

export interface PromptInput {
  title: string;
  body: string;
  tags: string[];
  isExample?: boolean;
  /** Defaults to the detected syntax, then Jinja2. */
  syntaxMode?: SyntaxMode;
}

export interface PromptUpdate {
  title: string;
  body: string;
  tags: string[];
  syntaxMode?: SyntaxMode;
}

export interface ImportResult {
  /** Records whose id was not in the library yet. */
  imported: number;
  /** Existing records replaced because the archive copy was newer. */
  updated: number;
  /** Existing records kept because the local copy was the same age or newer. */
  skipped: number;
  prompts: PromptRecord[];
}

export const EXAMPLE_PROMPTS: Array<{ title: string; body: string; tags: string[]; syntaxMode: SyntaxMode }> = [
  {
    title: 'Security Code Review',
    body: DEFAULT_TEMPLATE,
    tags: ['security', 'code-review', 'jinja2'],
    syntaxMode: 'jinja2',
  },
  {
    title: 'Pull Request Summarizer',
    body: 'Summarize the following {repo_name} pull request for {audience}.\n\nContext:\n{context}\n\nDiff:\n{code_diff}',
    tags: ['git', 'pr', 'python'],
    syntaxMode: 'python',
  },
  {
    title: 'SQL Query Optimizer',
    body: 'You are a {{db_engine}} performance expert. Analyze this query and explain how to optimize it for {{workload_type}}.\n\nQuery:\n{{sql_code}}',
    tags: ['sql', 'database', 'performance'],
    syntaxMode: 'jinja2',
  },
];

let dbPromise: Promise<IDBDatabase> | null = null;

function isSyntaxMode(value: unknown): value is SyntaxMode {
  return value === 'python' || value === 'jinja2';
}

function resolveSyntaxMode(explicit: unknown, body: string, fallback: SyntaxMode = 'jinja2'): SyntaxMode {
  return isSyntaxMode(explicit) ? explicit : detectSyntaxMode(body) ?? fallback;
}

/** Normalize an arbitrary date string to ISO-8601, or return null if it is not a date. */
function normalizeDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const cleaned = raw.trim().toLowerCase();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }
  return result;
}

export function validatePromptInput(input: { title: string; body: string }): string | null {
  const title = input.title.trim();
  if (!title) return 'Title is required.';
  if (title.length > MAX_TITLE_LENGTH) {
    return `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`;
  }
  if (!input.body.trim()) return 'Prompt body is required.';
  return null;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  );
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export function openDatabase(): Promise<IDBDatabase> {
  if (!isIndexedDBAvailable()) {
    return Promise.reject(new Error('IndexedDB is not available in this environment.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    let settled = false;
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const tx = req.transaction!;
      if (!db.objectStoreNames.contains(PROMPTS_STORE)) {
        const promptsStore = db.createObjectStore(PROMPTS_STORE, { keyPath: 'id' });
        promptsStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        promptsStore.createIndex('tags', 'tags', { unique: false, multiEntry: true });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' });
      }
      if (event.oldVersion >= 1 && event.oldVersion < 2) {
        // v1 -> v2: backfill syntaxMode from the body for existing records
        const cursorReq = tx.objectStore(PROMPTS_STORE).openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const rec = cursor.value as PromptRecord;
          if (!isSyntaxMode(rec.syntaxMode)) {
            cursor.update({ ...rec, syntaxMode: resolveSyntaxMode(undefined, rec.body) });
          }
          cursor.continue();
        };
      }
      tx.objectStore(META_STORE).put({ key: 'schemaVersion', value: DB_VERSION });
    };
    req.onblocked = () => {
      // Another tab still holds an older version open. Fail loudly instead of
      // leaving the library stuck on "Loading..." forever.
      if (settled) return;
      settled = true;
      dbPromise = null;
      reject(new Error('PromptFill was updated. Close other PromptFill tabs, then reload this page.'));
    };
    req.onsuccess = () => {
      const db = req.result;
      if (settled) {
        // Opened after we already reported "blocked"; the user will reload.
        db.close();
        return;
      }
      settled = true;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      if (settled) return;
      settled = true;
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open IndexedDB'));
    };
  });

  return dbPromise;
}

/**
 * Close and reset cached DB handle (useful for tests).
 */
export async function resetDatabaseConnection(): Promise<void> {
  if (dbPromise) {
    try {
      const db = await dbPromise;
      db.close();
    } catch {
      // ignore
    }
    dbPromise = null;
  }
}

/**
 * Report whether storage is already persistent, without prompting the user.
 */
export async function isStoragePersisted(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return false;
  }
  try {
    return await navigator.storage.persisted();
  } catch {
    return false;
  }
}

/**
 * Request persistent storage from the browser when available. Firefox shows a
 * permission prompt for this, so only call it in response to a user action.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/**
 * Seed the three built-in examples once if `meta.seeded` is absent.
 * Inserts examples and sets `meta.seeded` in the same transaction.
 */
export async function seedExamplesIfNeeded(): Promise<boolean> {
  const db = await openDatabase();
  const tx = db.transaction([PROMPTS_STORE, META_STORE], 'readwrite');
  const metaStore = tx.objectStore(META_STORE);
  const promptsStore = tx.objectStore(PROMPTS_STORE);

  const seededEntry = await requestToPromise<MetaEntry | undefined>(metaStore.get('seeded'));
  if (seededEntry?.value === true) {
    await transactionDone(tx);
    return false;
  }

  const baseTime = Date.now();
  EXAMPLE_PROMPTS.forEach((example, idx) => {
    // Stagger timestamps by 1s so ordering is deterministic
    const iso = new Date(baseTime - idx * 1000).toISOString();
    const record: PromptRecord = {
      id: generateId(),
      title: example.title,
      body: example.body,
      tags: normalizeTags(example.tags),
      createdAt: iso,
      updatedAt: iso,
      isExample: true,
      syntaxMode: example.syntaxMode,
    };
    promptsStore.put(record);
  });

  metaStore.put({ key: 'schemaVersion', value: DB_VERSION });
  metaStore.put({ key: 'seeded', value: true });

  await transactionDone(tx);
  return true;
}

function sortByUpdatedAtDesc(records: PromptRecord[]): PromptRecord[] {
  return [...records].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function listPrompts(): Promise<PromptRecord[]> {
  const db = await openDatabase();
  const tx = db.transaction(PROMPTS_STORE, 'readonly');
  const store = tx.objectStore(PROMPTS_STORE);
  const index = store.index('updatedAt');
  const results: PromptRecord[] = [];

  await new Promise<void>((resolve, reject) => {
    const req = index.openCursor(null, 'prev');
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        results.push(cursor.value as PromptRecord);
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to list prompts'));
  });

  return results;
}

export async function listPromptsByTag(tag: string): Promise<PromptRecord[]> {
  const db = await openDatabase();
  const tx = db.transaction(PROMPTS_STORE, 'readonly');
  const index = tx.objectStore(PROMPTS_STORE).index('tags');
  const records = await requestToPromise<PromptRecord[]>(index.getAll(tag.trim().toLowerCase()));
  return sortByUpdatedAtDesc(records);
}

export async function createPrompt(input: PromptInput): Promise<PromptRecord> {
  const validationError = validatePromptInput(input);
  if (validationError) {
    throw new Error(validationError);
  }
  const db = await openDatabase();
  const now = new Date().toISOString();
  const record: PromptRecord = {
    id: generateId(),
    title: input.title.trim().slice(0, MAX_TITLE_LENGTH),
    body: input.body,
    tags: normalizeTags(input.tags),
    createdAt: now,
    updatedAt: now,
    isExample: input.isExample ?? false,
    syntaxMode: resolveSyntaxMode(input.syntaxMode, input.body),
  };

  const tx = db.transaction(PROMPTS_STORE, 'readwrite');
  tx.objectStore(PROMPTS_STORE).put(record);
  await transactionDone(tx);
  return record;
}

export async function updatePrompt(id: string, updates: PromptUpdate): Promise<PromptRecord> {
  const validationError = validatePromptInput(updates);
  if (validationError) {
    throw new Error(validationError);
  }
  const db = await openDatabase();
  const tx = db.transaction(PROMPTS_STORE, 'readwrite');
  const store = tx.objectStore(PROMPTS_STORE);
  const existing = await requestToPromise<PromptRecord | undefined>(store.get(id));
  if (!existing) {
    throw new Error('Prompt not found.');
  }

  const updated: PromptRecord = {
    ...existing,
    title: updates.title.trim().slice(0, MAX_TITLE_LENGTH),
    body: updates.body,
    tags: normalizeTags(updates.tags),
    syntaxMode: isSyntaxMode(updates.syntaxMode)
      ? updates.syntaxMode
      : resolveSyntaxMode(existing.syntaxMode, updates.body),
    updatedAt: new Date().toISOString(),
  };
  store.put(updated);
  await transactionDone(tx);
  return updated;
}

export async function duplicatePrompt(id: string): Promise<PromptRecord> {
  const db = await openDatabase();
  const tx = db.transaction(PROMPTS_STORE, 'readwrite');
  const store = tx.objectStore(PROMPTS_STORE);
  const existing = await requestToPromise<PromptRecord | undefined>(store.get(id));
  if (!existing) {
    throw new Error('Prompt not found.');
  }

  const now = new Date().toISOString();
  const suffix = ' (Copy)';
  const baseTitle = existing.title.slice(0, MAX_TITLE_LENGTH - suffix.length);
  const copy: PromptRecord = {
    id: generateId(),
    title: `${baseTitle}${suffix}`,
    body: existing.body,
    tags: [...existing.tags],
    createdAt: now,
    updatedAt: now,
    isExample: false,
    syntaxMode: resolveSyntaxMode(existing.syntaxMode, existing.body),
  };
  store.put(copy);
  await transactionDone(tx);
  return copy;
}

export async function deletePrompt(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(PROMPTS_STORE, 'readwrite');
  tx.objectStore(PROMPTS_STORE).delete(id);
  await transactionDone(tx);
}

export async function exportAllPrompts(): Promise<PromptExportPayload> {
  const db = await openDatabase();
  const tx = db.transaction([PROMPTS_STORE, META_STORE], 'readonly');
  const prompts = await requestToPromise<PromptRecord[]>(tx.objectStore(PROMPTS_STORE).getAll());
  const versionEntry = await requestToPromise<MetaEntry | undefined>(
    tx.objectStore(META_STORE).get('schemaVersion')
  );
  await transactionDone(tx);

  return {
    schemaVersion: typeof versionEntry?.value === 'number' ? versionEntry.value : DB_VERSION,
    exportedAt: new Date().toISOString(),
    prompts: sortByUpdatedAtDesc(prompts),
  };
}

/**
 * Merge prompts from an export archive.
 *
 * Records are matched by id. A record that already exists is only replaced when the
 * archive copy has a strictly newer `updatedAt`, so re-importing an old backup never
 * clobbers newer local edits.
 */
export async function importPrompts(raw: unknown, fallbackMode: SyntaxMode = 'jinja2'): Promise<ImportResult> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid JSON archive: expected an object.');
  }
  const obj = raw as { prompts?: unknown };
  if (!Array.isArray(obj.prompts)) {
    throw new Error('Invalid JSON archive: missing "prompts" array.');
  }

  const now = new Date().toISOString();
  const incoming = new Map<string, PromptRecord>();

  for (const item of obj.prompts) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<Record<keyof PromptRecord, unknown>>;
    if (typeof rec.title !== 'string' || typeof rec.body !== 'string') continue;
    const title = rec.title.trim().slice(0, MAX_TITLE_LENGTH);
    if (!title || !rec.body.trim()) continue;

    const createdAt = normalizeDate(rec.createdAt) ?? now;
    const record: PromptRecord = {
      id: typeof rec.id === 'string' && rec.id.trim().length > 0 ? rec.id.trim() : generateId(),
      title,
      body: rec.body,
      tags: Array.isArray(rec.tags)
        ? normalizeTags(rec.tags.filter((t): t is string => typeof t === 'string'))
        : [],
      createdAt,
      updatedAt: normalizeDate(rec.updatedAt) ?? createdAt,
      isExample: Boolean(rec.isExample),
      syntaxMode: resolveSyntaxMode(rec.syntaxMode, rec.body, fallbackMode),
    };

    // Duplicate ids inside one archive: keep the newest copy
    const prior = incoming.get(record.id);
    if (!prior || record.updatedAt > prior.updatedAt) {
      incoming.set(record.id, record);
    }
  }

  if (incoming.size === 0) {
    throw new Error('No valid prompts found in the archive.');
  }

  const db = await openDatabase();
  const tx = db.transaction(PROMPTS_STORE, 'readwrite');
  const store = tx.objectStore(PROMPTS_STORE);
  const existingRecords = await requestToPromise<PromptRecord[]>(store.getAll());
  const existingById = new Map(existingRecords.map((r) => [r.id, r]));

  let imported = 0;
  let updated = 0;
  let skipped = 0;
  for (const rec of incoming.values()) {
    const existing = existingById.get(rec.id);
    if (!existing) {
      imported += 1;
      store.put(rec);
    } else if (rec.updatedAt > (normalizeDate(existing.updatedAt) ?? '')) {
      updated += 1;
      store.put(rec);
    } else {
      skipped += 1;
    }
  }
  await transactionDone(tx);

  const allPrompts = await listPrompts();
  return { imported, updated, skipped, prompts: allPrompts };
}

/**
 * Clear all records in `prompts` in a single transaction.
 * Does NOT touch `meta.seeded`, so examples stay deleted across reloads.
 */
export async function deleteAllPrompts(): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(PROMPTS_STORE, 'readwrite');
  tx.objectStore(PROMPTS_STORE).clear();
  await transactionDone(tx);
}
