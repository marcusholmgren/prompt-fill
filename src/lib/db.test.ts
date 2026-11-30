import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createPrompt,
  DB_NAME,
  DB_VERSION,
  openDatabase,
  PROMPTS_STORE,
  updatePrompt,
  deleteAllPrompts,
  deletePrompt,
  exportAllPrompts,
  importPrompts,
  listPrompts,
  listPromptsByTag,
  resetDatabaseConnection,
  seedExamplesIfNeeded,
} from './db';

async function wipeDatabase() {
  await resetDatabaseConnection();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

describe('db.ts (IndexedDB)', () => {
  beforeEach(async () => {
    await wipeDatabase();
  });

  it('seeds the three example prompts once and does not re-seed after deletion', async () => {
    const firstSeed = await seedExamplesIfNeeded();
    expect(firstSeed).toBe(true);

    const prompts = await listPrompts();
    expect(prompts).toHaveLength(3);
    expect(prompts.every((p) => p.isExample === true)).toBe(true);

    // Delete all three examples individually
    for (const p of prompts) {
      await deletePrompt(p.id);
    }
    expect(await listPrompts()).toHaveLength(0);

    // Calling seed again must NOT re-insert examples
    const secondSeed = await seedExamplesIfNeeded();
    expect(secondSeed).toBe(false);
    expect(await listPrompts()).toHaveLength(0);
  });

  it('exports valid JSON shape containing all prompts including isExample', async () => {
    await seedExamplesIfNeeded();
    await createPrompt({
      title: 'Custom Release Note',
      body: 'Release {{ version }} highlights',
      tags: ['release', 'changelog'],
    });

    const exported = await exportAllPrompts();
    expect(exported.schemaVersion).toBe(2);
    expect(typeof exported.exportedAt).toBe('string');
    expect(exported.prompts).toHaveLength(4);
    expect(exported.prompts.some((p) => p.isExample === true)).toBe(true);
    expect(exported.prompts.some((p) => p.isExample === false && p.title === 'Custom Release Note')).toBe(
      true
    );
  });

  it('filters prompts using the multi-entry tags index', async () => {
    await seedExamplesIfNeeded();
    const sqlPrompts = await listPromptsByTag('sql');
    expect(sqlPrompts).toHaveLength(1);
    expect(sqlPrompts[0].title).toBe('SQL Query Optimizer');
  });

  it('deleteAllPrompts clears all prompts and keeps meta.seeded intact', async () => {
    await seedExamplesIfNeeded();
    await createPrompt({
      title: 'Temp Prompt',
      body: 'Hello {{ name }}',
      tags: ['temp'],
    });
    expect(await listPrompts()).toHaveLength(4);

    await deleteAllPrompts();
    expect(await listPrompts()).toHaveLength(0);

    // Re-running seed after delete-all must keep store empty
    const seededAgain = await seedExamplesIfNeeded();
    expect(seededAgain).toBe(false);
    expect(await listPrompts()).toHaveLength(0);
  });

  it('imports a previously exported prompt archive', async () => {
    await seedExamplesIfNeeded();
    const exported = await exportAllPrompts();
    await deleteAllPrompts();
    expect(await listPrompts()).toHaveLength(0);

    const { imported, prompts } = await importPrompts(exported);
    expect(imported).toBe(3);
    expect(prompts).toHaveLength(3);
  });

  it('stores a syntaxMode on every record (explicit, detected, or seeded)', async () => {
    await seedExamplesIfNeeded();
    const seeded = await listPrompts();
    expect(seeded.find((p) => p.title === 'Pull Request Summarizer')?.syntaxMode).toBe('python');

    const explicit = await createPrompt({ title: 'A', body: 'Emit {{name}}; topic {topic}', tags: [], syntaxMode: 'python' });
    expect(explicit.syntaxMode).toBe('python');

    const detected = await createPrompt({ title: 'B', body: 'Hello {who}', tags: [] });
    expect(detected.syntaxMode).toBe('python');

    const updated = await updatePrompt(detected.id, { title: 'B', body: 'Hello {who}', tags: [], syntaxMode: 'jinja2' });
    expect(updated.syntaxMode).toBe('jinja2');
  });

  it('merges imports by id: new records added, newer replace, older are skipped', async () => {
    const local = await createPrompt({ title: 'Local', body: 'Local {{ x }}', tags: [] });
    const other = await createPrompt({ title: 'Other', body: 'Other {{ y }}', tags: [] });

    const result = await importPrompts({
      prompts: [
        { ...local, title: 'Stale backup', updatedAt: '2000-01-01T00:00:00.000Z' },
        { ...other, title: 'Newer from archive', updatedAt: '2999-01-01T00:00:00.000Z' },
        { id: 'brand-new', title: 'New', body: 'New {{ z }}', tags: [] },
      ],
    });

    expect(result).toMatchObject({ imported: 1, updated: 1, skipped: 1 });
    const byId = new Map(result.prompts.map((p) => [p.id, p]));
    expect(byId.get(local.id)?.title).toBe('Local');
    expect(byId.get(other.id)?.title).toBe('Newer from archive');
    expect(byId.get('brand-new')?.title).toBe('New');
  });

  it('normalizes import dates and backfills syntaxMode for v1 archives', async () => {
    const { prompts } = await importPrompts({
      schemaVersion: 1,
      prompts: [
        { id: 'p1', title: 'Dated', body: 'Hi {name}', tags: [], createdAt: 'March 5, 2024 10:00 UTC', updatedAt: 'garbage' },
      ],
    });
    const rec = prompts.find((p) => p.id === 'p1')!;
    expect(rec.createdAt).toBe('2024-03-05T10:00:00.000Z');
    expect(rec.updatedAt).toBe(rec.createdAt);
    expect(rec.syntaxMode).toBe('python');
  });

  it('upgrades a v1 database by backfilling syntaxMode', async () => {
    await resetDatabaseConnection();
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(PROMPTS_STORE, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
        store.createIndex('tags', 'tags', { unique: false, multiEntry: true });
        req.result.createObjectStore('meta', { keyPath: 'key' });
        store.put({
          id: 'legacy',
          title: 'Legacy',
          body: 'Summarize {repo} for {audience}',
          tags: [],
          createdAt: '2024-01-01T00:00:00.000Z',
          updatedAt: '2024-01-01T00:00:00.000Z',
          isExample: false,
        });
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(req.error);
    });

    const db = await openDatabase();
    expect(db.version).toBe(DB_VERSION);
    const [legacy] = await listPrompts();
    expect(legacy.syntaxMode).toBe('python');
  });
});
