/** Test helpers: a fake site behind a fake fetch, and a Fetcher that never waits. */
import { Fetcher } from "./fetcher.ts";

export type FakeSite = Record<string, [number, string | Uint8Array, string?]>;

/** path (+ query) → [status, body, content-type]. Unknown paths are 404. */
export function fakeFetch(site: FakeSite): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    const u = new URL(url);
    const hit = site[u.pathname + u.search] ?? site[u.pathname];
    const [status, body, type] = hit ?? [404, "not found", "text/html"];
    const res = new Response(body as BodyInit, {
      status,
      headers: { "content-type": type ?? (typeof body === "string" && body.trim().startsWith("<?xml") ? "application/xml" : "text/html; charset=utf-8") },
    });
    Object.defineProperty(res, "url", { value: url });
    return res;
  }) as typeof fetch;
}

export const quickFetcher = (f: typeof fetch) => new Fetcher({ userAgent: "Test/1", fetchImpl: f, sleep: async () => {}, minIntervalMs: 0 });
