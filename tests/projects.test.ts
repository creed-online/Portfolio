import { describe, expect, it } from 'vitest';
import rawText from '../public/data/projects.embedded.json?raw';
import { validateEmbeddedData } from '../src/data/projects';

const raw: unknown = JSON.parse(rawText);
const clone = (): any => structuredClone(raw);

describe('committed projects.embedded.json', () => {
  const data = validateEmbeddedData(raw);

  it('has items with 384-dim embeddings', () => {
    expect(data.items.length).toBeGreaterThanOrEqual(10);
    expect(data.meta.dims).toBe(384);
    for (const it of data.items) expect(it.embedding).toHaveLength(384);
  });

  it('gives every project a live link or a public repo', () => {
    const missing = data.items
      .filter((it) => it.kind === 'project')
      .filter((it) => !/^https?:\/\//.test(it.links?.demo ?? '') && !/^https?:\/\//.test(it.links?.github ?? ''))
      .map((it) => it.id);
    expect(missing).toEqual([]);
  });

  it('keeps every position within [-1, 1]', () => {
    for (const it of data.items) for (const v of it.position) expect(Math.abs(v)).toBeLessThanOrEqual(1);
  });

  it('has unique ids and valid cluster ids', () => {
    const ids = data.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    const cids = new Set(data.clusters.map((c) => c.id));
    for (const it of data.items) expect(cids.has(it.cluster)).toBe(true);
    expect(data.clusters.reduce((s, c) => s + c.size, 0)).toBe(data.items.length);
  });
});

describe('validateEmbeddedData rejects malformed input', () => {
  it('non-objects', () => {
    expect(() => validateEmbeddedData(null)).toThrow(/root/);
    expect(() => validateEmbeddedData([])).toThrow(/root/);
  });
  it('wrong embedding length', () => {
    const d = clone();
    d.items[0].embedding = [0.1];
    expect(() => validateEmbeddedData(d)).toThrow(/items\[0\]\.embedding/);
  });
  it('duplicate ids', () => {
    const d = clone();
    d.items[1].id = d.items[0].id;
    expect(() => validateEmbeddedData(d)).toThrow(/duplicate id/);
  });
  it('unknown cluster and bad kind, listing both', () => {
    const d = clone();
    d.items[0].cluster = 99;
    d.items[1].kind = 'nope';
    expect(() => validateEmbeddedData(d)).toThrow(/not in clusters[\s\S]*kind/);
  });
  it('bad position', () => {
    const d = clone();
    d.items[0].position = [0, 1];
    expect(() => validateEmbeddedData(d)).toThrow(/position/);
  });
  it('missing meta', () => {
    const d = clone();
    delete d.meta;
    expect(() => validateEmbeddedData(d)).toThrow(/meta/);
  });
});
