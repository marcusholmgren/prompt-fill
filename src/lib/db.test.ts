import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createPrompt,
  DB_NAME,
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
    expect(exported.schemaVersion).toBe(1);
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
});
