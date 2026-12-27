/**
 * What things are called (ui-ssot-plan.md, layer 1). One vocabulary per enum:
 * every value has one label and one tone, used by every page, by Convex and by
 * the reports. Pure and dependency-free so all runtimes can import it.
 */

/** The colour family of a value. StatusPill, Notice and the rest map a tone to classes. */
export type Tone = "ok" | "warn" | "danger" | "info" | "neutral" | "brand";
export const TONES: readonly Tone[] = ["ok", "warn", "danger", "info", "neutral", "brand"];

export interface Term {
  label: string;
  tone: Tone;
  /** One line explaining the value, for tooltips. */
  hint?: string;
}

export interface Vocab<K extends string> {
  /** Values in display order. */
  readonly ids: readonly K[];
  readonly terms: Readonly<Record<K, Term>>;
  /** Other spellings of a value (old names, other runtimes' names) → the value. */
  readonly aliases: Readonly<Record<string, K>>;
  has(v: unknown): v is K;
  /** The value, aliases resolved; null for anything unknown. */
  key(v: unknown): K | null;
  term(v: unknown): Term | null;
  /** The label; an unknown value is shown as itself (underscores as spaces), a missing one as `empty`. */
  label(v: unknown, empty?: string): string;
  /** The label inside a sentence: first letter lowercased unless it's an acronym or a name ("ANAF", "LinkedIn"). */
  inline(v: unknown, empty?: string): string;
  tone(v: unknown): Tone;
  /** For selects and script options. */
  options(): Array<{ value: K; label: string }>;
}

const PROPER = /^(LinkedIn|WhatsApp|Apify|Claude|Gmail|Google)\b/;

/** Lowercase the first letter, unless the first word is an acronym (ANAF, MFP) or a name (LinkedIn). */
export function lowerFirst(s: string): string {
  if (s.length < 2 || PROPER.test(s) || s[1] !== s[1]!.toLowerCase()) return s;
  return s[0]!.toLowerCase() + s.slice(1);
}

export function defineVocab<K extends string>(terms: Record<K, Term>, aliases: Record<string, NoInfer<K>> = {}): Vocab<K> {
  const ids = Object.keys(terms) as K[];
  const has = (v: unknown): v is K => typeof v === "string" && Object.prototype.hasOwnProperty.call(terms, v);
  const key = (v: unknown): K | null => (has(v) ? v : typeof v === "string" && Object.prototype.hasOwnProperty.call(aliases, v) ? aliases[v]! : null);
  const term = (v: unknown): Term | null => {
    const k = key(v);
    return k ? terms[k] : null;
  };
  const label = (v: unknown, empty = "—"): string => {
    if (v == null || v === "") return empty;
    return term(v)?.label ?? String(v).replace(/_/g, " ");
  };
  return {
    ids,
    terms,
    aliases,
    has,
    key,
    term,
    label,
    inline: (v, empty) => (term(v) ? lowerFirst(label(v, empty)) : label(v, empty)),
    tone: (v) => term(v)?.tone ?? "neutral",
    options: () => ids.map((value) => ({ value, label: terms[value].label })),
  };
}
