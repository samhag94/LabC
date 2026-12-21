/** A string is sent as text, `{ status }` as an error, anything else as JSON. */
type Reply = unknown;

/** Replaces `fetch` and returns the list of requested URLs. */
export function mockFetch(reply: (url: string, init?: RequestInit) => Reply): string[] {
  const urls: string[] = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    const body = await reply(url, init);
    const status = (body as { status?: number } | null)?.status ?? 200;
    return {
      ok: status < 400,
      status,
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    } as Response;
  });
  return urls;
}
