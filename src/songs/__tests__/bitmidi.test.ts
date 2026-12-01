import { describe, expect, it } from 'vitest';
import { parseSearch } from '../bitmidi';

describe('bitmidi', () => {
  it('parses search results', () => {
    const r = parseSearch({
      result: {
        results: [{ id: 42, name: 'minecraft_sweden.mid', slug: 'minecraft-sweden-mid', url: '/minecraft-sweden-mid', downloadUrl: '/uploads/42.mid', plays: 9 }],
        total: 1,
        pageTotal: 1,
      },
    });
    expect(r.results[0]).toEqual({
      id: 42, name: 'minecraft sweden', plays: 9,
      downloadUrl: 'https://bitmidi.com/uploads/42.mid',
      pageUrl: 'https://bitmidi.com/minecraft-sweden-mid',
    });
  });
  it('rejects unexpected payloads', () => {
    expect(() => parseSearch({ error: { message: 'x' } })).toThrow();
  });
});
