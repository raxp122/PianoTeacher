import { describe, expect, it } from 'vitest';
import { decode, encode, parseBackup } from '../backup';

describe('backup', () => {
  it('round-trips binary data through JSON', () => {
    const data = new Uint8Array([0, 1, 2, 250, 255]).buffer;
    const value = { id: 'x', title: 'Song', data, nested: [{ data }], n: 3 };
    const back = decode(JSON.parse(JSON.stringify(encode(value)))) as typeof value;
    expect(back.title).toBe('Song');
    expect(new Uint8Array(back.data)).toEqual(new Uint8Array([0, 1, 2, 250, 255]));
    expect(new Uint8Array(back.nested[0].data)).toEqual(new Uint8Array([0, 1, 2, 250, 255]));
  });
  it('rejects files that are not backups', () => {
    expect(() => parseBackup('{"hello":1}')).toThrow();
    expect(parseBackup(JSON.stringify({ app: 'pianoteacher', version: 1, exportedAt: '', local: {}, db: {} })).app).toBe('pianoteacher');
  });
});
