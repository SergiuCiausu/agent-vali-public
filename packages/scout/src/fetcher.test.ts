import { describe, expect, it } from "vitest";
import { Fetcher, type CachedResponse } from "./fetcher.ts";
import { fakeFetch } from "./test_site.ts";

describe("Fetcher", () => {
  it("refuses what robots.txt disallows, without calling the page", async () => {
    const calls: string[] = [];
    const base = fakeFetch({ "/robots.txt": [200, "User-agent: *\nDisallow: /privat", "text/plain"], "/privat/x": [200, "secret"] });
    const f = new Fetcher({
      userAgent: "T",
      minIntervalMs: 0,
      sleep: async () => {},
      fetchImpl: (async (u: string) => (calls.push(String(u)), base(u))) as typeof fetch,
    });
    const r = await f.get("https://ex.ro/privat/x");
    expect(r.status).toBe(0);
    expect(r.error).toBe("oprit de robots.txt");
    expect(calls).toEqual(["https://ex.ro/robots.txt"]);
  });

  it("waits between requests to the same domain", async () => {
    let clock = 0;
    const waits: number[] = [];
    const f = new Fetcher({
      userAgent: "T",
      minIntervalMs: 1000,
      now: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
      fetchImpl: fakeFetch({ "/a": [200, "a"], "/b": [200, "b"] }),
    });
    await Promise.all([f.get("https://ex.ro/a"), f.get("https://ex.ro/b")]);
    // robots.txt, then /a and /b, each 1 s after the previous request.
    expect(waits).toEqual([1000, 1000]);
  });

  it("serves from the cache, binary bodies included", async () => {
    const store = new Map<string, CachedResponse>();
    const cache = { get: async (k: string) => store.get(k) ?? null, set: async (k: string, v: CachedResponse) => void store.set(k, v) };
    const bytes = new Uint8Array([0x1f, 0x8b, 1, 2, 255]);
    let n = 0;
    const base = fakeFetch({ "/s.xml.gz": [200, bytes, "application/x-gzip"] });
    const mk = () =>
      new Fetcher({ userAgent: "T", minIntervalMs: 0, sleep: async () => {}, cache, fetchImpl: (async (u: string) => (n++, base(u))) as typeof fetch });
    await mk().get("https://ex.ro/s.xml.gz");
    const again = await mk().get("https://ex.ro/s.xml.gz");
    expect(again.fromCache).toBe(true);
    expect([...again.bytes]).toEqual([...bytes]);
    expect(n).toBe(2); // robots.txt (a 404, cached too) + the file, once each
  });

  it("network errors become status 0", async () => {
    const f = new Fetcher({
      userAgent: "T",
      minIntervalMs: 0,
      sleep: async () => {},
      fetchImpl: (async () => {
        throw new Error("ECONNREFUSED");
      }) as typeof fetch,
    });
    expect(await f.get("https://ex.ro/")).toMatchObject({ status: 0, error: "ECONNREFUSED" });
  });
});
