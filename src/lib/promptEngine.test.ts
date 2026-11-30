import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TEMPLATE,
  parsePersistedState,
  sanitizeValues,
  savePersistedState,
  STORAGE_KEY,
} from './promptEngine';

describe('promptEngine persisted state', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('drops non-string values instead of passing them to .trim() callers', () => {
    const state = parsePersistedState(
      JSON.stringify({ template: 'x', values: { role: 5, lang: 'Go', nested: { a: 1 }, nil: null } })
    );
    expect(state.values).toEqual({ lang: 'Go' });
  });

  it('falls back to defaults for corrupted JSON or non-object payloads', () => {
    expect(parsePersistedState('{not json').template).toBe(DEFAULT_TEMPLATE);
    expect(parsePersistedState('null').template).toBe(DEFAULT_TEMPLATE);
    expect(parsePersistedState('42').template).toBe(DEFAULT_TEMPLATE);
  });

  it('rejects arrays as values', () => {
    expect(sanitizeValues(['a'])).toBeNull();
  });

  it('persists defaultSyntaxMode separately from the workspace mode', () => {
    const state = parsePersistedState(JSON.stringify({ syntaxMode: 'jinja2', defaultSyntaxMode: 'python' }));
    expect(state.syntaxMode).toBe('jinja2');
    expect(state.defaultSyntaxMode).toBe('python');
  });

  it('reports failure when localStorage rejects the write', () => {
    const state = parsePersistedState(null);
    expect(savePersistedState(state)).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(savePersistedState(state)).toBe(false);
  });
});
