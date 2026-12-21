/** Request and response plumbing shared by the two K-samsök based clients. */
import { fetchJson } from './http';

export const KSAMSOK_ORIGIN = 'https://kulturarvsdata.se';
export const KSAMSOK_API_URL = `${KSAMSOK_ORIGIN}/ksamsok/api`;

/**
 * K-samsök has its own XML-to-JSON conversion, where a list with a single
 * element becomes a bare object and an empty list may be missing.
 */
export function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Response of `method=search` for record schemas other than JSON-LD. */
export interface KsamsokSearchResponse<R> {
  result: {
    error?: string;
    totalHits?: number;
    records?: { record?: R | R[] } | [];
  };
}

/** Unpacks a search response. K-samsök errors become exceptions. */
export function parseSearch<R>(response: KsamsokSearchResponse<R>): { total: number; records: R[] } {
  const { error, totalHits = 0, records } = response.result;
  if (error) throw new Error(`K-samsök: ${error}`);
  return {
    total: totalHits,
    records: records && !Array.isArray(records) ? asArray(records.record) : [],
  };
}

/**
 * Runs a search. The API answers without a key today; if one is needed, set
 * `EXPO_PUBLIC_KSAMSOK_API_KEY` and it is sent as the `x-api` parameter.
 */
export async function ksamsokSearch<R>(
  params: Record<string, string>,
): Promise<{ total: number; records: R[] }> {
  const apiKey = process.env.EXPO_PUBLIC_KSAMSOK_API_KEY;
  const query = Object.entries({
    method: 'search',
    version: '1.1',
    ...params,
    ...(apiKey ? { 'x-api': apiKey } : {}),
  })
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  return parseSearch(
    await fetchJson<KsamsokSearchResponse<R>>(`${KSAMSOK_API_URL}?${query}`, { timeoutMs: 25_000 }),
  );
}
