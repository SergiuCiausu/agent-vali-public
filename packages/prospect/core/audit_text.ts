/**
 * Pure helpers shared by the audit action, the seeder, and (later) the
 * question editor UI. No Convex imports, so the UI can import this file too.
 */

/** Lowercase, strip diacritics (incl. Romanian ș/ț cedilla forms), drop punctuation, collapse spaces. */
export function foldText(s: string): string {
  return s
    .toLowerCase()
    .replace(/ş/g, "ș").replace(/ţ/g, "ț")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// EN + RO filler words that shouldn't make two questions look alike.
const STOP = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "with", "at", "by", "from", "is", "are", "do", "does",
  "you", "your", "how", "what", "which", "who", "when", "where", "much", "many", "it", "its", "this", "that", "there", "have", "has",
  "si", "sau", "de", "la", "in", "pe", "cu", "din", "pentru", "este", "sunt", "ce", "cum", "care", "cat", "cate", "cati", "voi", "va", "dvs", "un", "o", "al", "ale", "lui", "le",
]);

/**
 * Meaningful tokens of a question, crudely stemmed to 5 chars so
 * "reactive"/"reacting" and "maintenance"/"maintain" match. Works for RO too.
 */
export function tokens(text: string): Set<string> {
  return new Set(
    foldText(text).split(" ")
      .filter(t => t.length > 1 && !STOP.has(t))
      .map(t => (t.length > 5 ? t.slice(0, 5) : t)),
  );
}

/**
 * 0..1. Average of Jaccard (penalises extra words) and overlap-vs-shorter
 * (catches a short rewording of a long question). Exact folded match is 1.
 */
export function similarity(a: string, b: string): number {
  if (foldText(a) === foldText(b)) return 1;
  const A = tokens(a);
  const B = tokens(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  const jaccard = inter / (A.size + B.size - inter);
  const overlap = inter / Math.min(A.size, B.size);
  return (jaccard + overlap) / 2;
}

/** Tuned on the seed library: paraphrases score ~0.6–0.7, unrelated questions in the same section < 0.35. */
export const SIMILAR_THRESHOLD = 0.55;

/** Up to `limit` library questions that look like `text`, best first. Archived ones excluded. */
export function findSimilar<Q extends { qid: string; text: string; archived: boolean }>(
  text: string,
  library: Q[],
  opts: { limit?: number; excludeQid?: string } = {},
): Array<Q & { score: number }> {
  if (tokens(text).size === 0) return [];
  return library
    .filter(q => !q.archived && q.qid !== opts.excludeQid)
    .map(q => ({ ...q, score: similarity(text, q.text) }))
    .filter(q => q.score >= SIMILAR_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.limit ?? 3);
}

/** URL-safe preset key from a name: "Metal fabrication" → "metal-fabrication". */
export function slugify(name: string): string {
  return foldText(name).replace(/\s+/g, "-").slice(0, 48) || "preset";
}

/** FNV-1a 32-bit. Stable across runtimes, used to pick mock answers deterministically. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Same lead + same question → same answer index; different leads differ. */
export function pickIndex(leadId: string, qid: string, n: number): number {
  return n <= 0 ? 0 : hash32(`${leadId}|${qid}`) % n;
}

/** First preset whose CAEN prefix matches, else the default. Archived presets never match. */
export function choosePreset<P extends { key: string; caenPrefixes: string[]; isDefault: boolean; archived: boolean }>(
  presets: P[],
  caen: string | null | undefined,
): P | null {
  const live = presets.filter(p => !p.archived);
  if (caen) {
    // Longest prefix wins, so "2511" beats "25".
    let best: P | null = null;
    let bestLen = 0;
    for (const p of live) {
      for (const pre of p.caenPrefixes) {
        if (caen.startsWith(pre) && pre.length > bestLen) { best = p; bestLen = pre.length; }
      }
    }
    if (best) return best;
  }
  return live.find(p => p.isDefault) ?? null;
}
