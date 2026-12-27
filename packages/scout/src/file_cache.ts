/** Node-only response cache: one JSON file per request, for the CLI. */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CachedResponse, ResponseCache } from "./fetcher.ts";

export function fileCache(dir: string): ResponseCache {
  const path = (key: string) => join(dir, createHash("sha1").update(key).digest("hex") + ".json");
  let made = false;
  return {
    async get(key) {
      try {
        return JSON.parse(await readFile(path(key), "utf8")) as CachedResponse;
      } catch {
        return null;
      }
    },
    async set(key, value) {
      if (!made) {
        await mkdir(dir, { recursive: true });
        made = true;
      }
      await writeFile(path(key), JSON.stringify(value));
    },
  };
}
