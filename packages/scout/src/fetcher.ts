/**
 * Polite fetch for supplier sites (web-scout-plan.md §5): robots.txt
 * checked before every request, one request at a time per domain with a
 * gap between them (or the site's Crawl-delay, up to 10 s), timeouts, a
 * size cap, GET only, no cookies. An optional cache keeps responses.
 */
import { EMPTY_ROBOTS, isAllowed, parseRobots, type Robots } from "./robots.ts";

export type FetchResult = {
  url: string;
  finalUrl: string;
  /** 0 = not fetched (see `error`). */
  status: number;
  contentType: string;
  /** Response headers, names lowercased. */
  headers: Record<string, string>;
  bytes: Uint8Array;
  text: string;
  fromCache: boolean;
  error: string | null;
  ms: number;
};

export type CachedResponse = Omit<FetchResult, "bytes" | "text" | "fromCache" | "ms"> & { body: string; base64: boolean; savedAt: number };

function isTextual(contentType: string, url: string): boolean {
  if (/\.gz($|\?)/i.test(url) || /gzip|octet-stream/i.test(contentType)) return false;
  return true;
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** forEach, not entries(): Convex's lib has no dom.iterable. */
function headerRecord(h: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  h.forEach((v, k) => {
    out[k.toLowerCase()] = v;
  });
  return out;
}

export interface ResponseCache {
  get(key: string): Promise<CachedResponse | null>;
  set(key: string, value: CachedResponse): Promise<void>;
}

export type FetcherOptions = {
  userAgent: string;
  /** Gap between two requests to the same domain. */
  minIntervalMs?: number;
  timeoutMs?: number;
  maxBytes?: number;
  cache?: ResponseCache | null;
  cacheTtlMs?: number;
  /** Tests: a fake fetch. */
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

const MAX_CRAWL_DELAY_MS = 10_000;

function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

function charsetOf(contentType: string, head: string): string {
  const fromHeader = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  const fromMeta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  return (fromHeader ?? fromMeta ?? "utf-8").toLowerCase();
}

export function decode(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  try {
    return new TextDecoder(charsetOf(contentType, head)).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

export class Fetcher {
  readonly userAgent: string;
  private readonly opts: Required<Omit<FetcherOptions, "cache">> & { cache: ResponseCache | null };
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly lastAt = new Map<string, number>();
  private readonly robots = new Map<string, Promise<Robots>>();
  /** Requests that went over the network, per host. */
  readonly counts = new Map<string, number>();

  constructor(o: FetcherOptions) {
    this.userAgent = o.userAgent;
    this.opts = {
      userAgent: o.userAgent,
      minIntervalMs: o.minIntervalMs ?? 1000,
      timeoutMs: o.timeoutMs ?? 15_000,
      maxBytes: o.maxBytes ?? 5_000_000,
      cache: o.cache ?? null,
      cacheTtlMs: o.cacheTtlMs ?? 24 * 3600_000,
      fetchImpl: o.fetchImpl ?? fetch,
      now: o.now ?? Date.now,
      sleep: o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    };
  }

  /** robots.txt of the site, fetched once. A missing or broken file allows everything. */
  robotsFor(url: string): Promise<Robots> {
    const origin = new URL(url).origin;
    let p = this.robots.get(origin);
    if (!p) {
      p = this.raw(`${origin}/robots.txt`).then((r) =>
        r.status >= 200 && r.status < 300 && !/html/i.test(r.contentType) ? parseRobots(r.text, this.userAgent) : EMPTY_ROBOTS,
      );
      this.robots.set(origin, p);
    }
    return p;
  }

  async get(url: string, headers: Record<string, string> = {}): Promise<FetchResult> {
    const robots = await this.robotsFor(url);
    if (!isAllowed(robots, url)) return this.failed(url, "oprit de robots.txt");
    return this.raw(url, headers, robots.crawlDelaySec);
  }

  private failed(url: string, error: string): FetchResult {
    return { url, finalUrl: url, status: 0, contentType: "", headers: {}, bytes: new Uint8Array(), text: "", fromCache: false, error, ms: 0 };
  }

  private async raw(url: string, headers: Record<string, string> = {}, crawlDelaySec: number | null = null): Promise<FetchResult> {
    const key = `${url}\n${JSON.stringify(headers)}`;
    const { cache, cacheTtlMs, now } = this.opts;
    if (cache) {
      const hit = await cache.get(key);
      if (hit && now() - hit.savedAt < cacheTtlMs) {
        const { body, base64, savedAt: _s, ...rest } = hit;
        const bytes = base64 ? fromBase64(body) : new TextEncoder().encode(body);
        return { ...rest, bytes, text: base64 ? decode(bytes, hit.contentType) : body, fromCache: true, ms: 0 };
      }
    }
    const res = await this.throttled(url, crawlDelaySec, () => this.network(url, headers));
    if (cache && res.status > 0) {
      const { bytes, text, fromCache: _f, ms: _m, ...rest } = res;
      const binary = !isTextual(res.contentType, res.url);
      await cache.set(key, { ...rest, body: binary ? toBase64(bytes) : text, base64: binary, savedAt: now() });
    }
    return res;
  }

  /** One request at a time per host, with the gap between them. */
  private throttled<T>(url: string, crawlDelaySec: number | null, run: () => Promise<T>): Promise<T> {
    const host = hostOf(url);
    const gap = Math.max(this.opts.minIntervalMs, Math.min((crawlDelaySec ?? 0) * 1000, MAX_CRAWL_DELAY_MS));
    const prev = this.queues.get(host) ?? Promise.resolve();
    const next = prev.then(async () => {
      const last = this.lastAt.get(host);
      const wait = last === undefined ? 0 : last + gap - this.opts.now();
      if (wait > 0) await this.opts.sleep(wait);
      try {
        return await run();
      } finally {
        this.lastAt.set(host, this.opts.now());
      }
    });
    this.queues.set(host, next.catch(() => undefined));
    return next;
  }

  private async network(url: string, headers: Record<string, string>): Promise<FetchResult> {
    const started = this.opts.now();
    const host = hostOf(url);
    this.counts.set(host, (this.counts.get(host) ?? 0) + 1);
    try {
      const r = await this.opts.fetchImpl(url, {
        method: "GET",
        redirect: "follow",
        credentials: "omit",
        headers: {
          "user-agent": this.userAgent,
          accept: "text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8",
          "accept-language": "ro-RO,ro;q=0.9,en;q=0.6",
          ...headers,
        },
        signal: AbortSignal.timeout(this.opts.timeoutMs),
      });
      const contentType = r.headers.get("content-type") ?? "";
      const buf = new Uint8Array(await r.arrayBuffer());
      const bytes = buf.length > this.opts.maxBytes ? buf.subarray(0, this.opts.maxBytes) : buf;
      return {
        url,
        finalUrl: r.url || url,
        status: r.status,
        contentType,
        headers: headerRecord(r.headers),
        bytes,
        text: decode(bytes, contentType),
        fromCache: false,
        error: r.ok ? null : `HTTP ${r.status}`,
        ms: this.opts.now() - started,
      };
    } catch (e) {
      const msg = e instanceof Error ? (e.name === "TimeoutError" ? "timeout" : e.message) : String(e);
      return { ...this.failed(url, msg), ms: this.opts.now() - started };
    }
  }
}
