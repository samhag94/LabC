/** Small fetch helpers shared by all API clients. */

/** Generic client name. Overpass rejects requests that have no User-Agent. */
const USER_AGENT = 'expo-map-client/1.0';
const DEFAULT_TIMEOUT_MS = 15_000;

export interface RequestOptions extends RequestInit {
  timeoutMs?: number;
}

/**
 * Fetches a text body, or throws on network errors, timeouts and non-2xx codes.
 * The timeout covers the body as well as the headers.
 */
export async function fetchText(url: string, options: RequestOptions = {}): Promise<string> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, headers, ...init } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const { host } = new URL(url);
  let status: number;
  try {
    const response = await fetch(url, {
      ...init,
      headers: { 'User-Agent': USER_AGENT, ...(headers as Record<string, string>) },
      signal: controller.signal,
    });
    if (response.ok) return await response.text();
    status = response.status;
  } catch {
    // The platform's own messages are English stack-trace text, so they are replaced.
    throw new Error(
      controller.signal.aborted
        ? `${host} svarade inte inom ${timeoutMs / 1000} s`
        : `Kunde inte nå ${host}`,
    );
  } finally {
    clearTimeout(timer);
  }
  throw new Error(`${host} svarade med HTTP ${status}`);
}

/**
 * Fetches JSON. The body is always validated, because some services (such as
 * the Overpass mirrors) send an HTML error page with status 200.
 */
export async function fetchJson<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const text = await fetchText(url, {
    ...options,
    headers: { Accept: 'application/json', ...(options.headers as Record<string, string>) },
  });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${new URL(url).host} svarade inte med giltig JSON`);
  }
}

/** Like `Promise.all(items.map(fn))` with at most `limit` calls in flight. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
