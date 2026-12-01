/**
 * BitMidi (bitmidi.com): free MIDI archive with a public, CORS-enabled
 * search API. Endpoints per the open-source server (feross/bitmidi.com):
 *   GET /api/midi/search?q=&page=&pageSize=  -> { result: { results, total, pageTotal } }
 *   files at /uploads/<id>.mid
 */
export const BITMIDI = 'https://bitmidi.com';

export interface OnlineMidi {
  id: number;
  name: string;
  plays: number;
  downloadUrl: string;
  pageUrl: string;
}

export interface OnlineSearch {
  results: OnlineMidi[];
  total: number;
  pageTotal: number;
}

interface RawItem {
  id: number;
  name: string;
  plays?: number;
  slug?: string;
  url?: string;
  downloadUrl?: string;
}

export function parseSearch(json: unknown): OnlineSearch {
  const r = (json as { result?: { results?: RawItem[]; total?: number; pageTotal?: number } })?.result;
  if (!r || !Array.isArray(r.results)) throw new Error('Unexpected response');
  return {
    results: r.results.map((it) => ({
      id: it.id,
      name: it.name.replace(/\.(mid|midi|kar)$/i, '').replace(/[_-]+/g, ' ').trim(),
      plays: it.plays ?? 0,
      downloadUrl: BITMIDI + (it.downloadUrl ?? `/uploads/${it.id}.mid`),
      pageUrl: BITMIDI + (it.url ?? (it.slug ? `/${it.slug}` : '')),
    })),
    total: r.total ?? r.results.length,
    pageTotal: r.pageTotal ?? 1,
  };
}

export async function searchOnline(q: string, page = 0, signal?: AbortSignal): Promise<OnlineSearch> {
  const url = `${BITMIDI}/api/midi/search?q=${encodeURIComponent(q)}&page=${page}&pageSize=20`;
  const res = await fetch(url, { signal });
  if (res.status === 404) return { results: [], total: 0, pageTotal: 0 };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseSearch(await res.json());
}

export async function downloadOnline(item: OnlineMidi): Promise<ArrayBuffer> {
  const res = await fetch(item.downloadUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.arrayBuffer();
}

export const manualSearchUrl = (q: string) => `${BITMIDI}/search?q=${encodeURIComponent(q)}`;
