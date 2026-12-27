/**
 * Numbers in the chosen language. Romanian uses the exported ro_format.ts
 * (the same formatting the app shows); English uses Intl.
 */
import { percent as roPercent, roNumber, ron as roRon, usd as roUsd } from "@prospect/core/ro_format";
import type { Lang } from "./i18n";

const enNum = new Intl.NumberFormat("en-US");

export function num(n: number, lang: Lang): string {
  return lang === "ro" ? roNumber(n) : enNum.format(n);
}

export function money(n: number, lang: Lang, compact = false): string {
  if (lang === "ro") return roRon(n, { compact });
  if (!compact) return `RON ${enNum.format(Math.round(n))}`;
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (abs >= 1e9) return `${sign}RON ${(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}RON ${(abs / 1e6).toFixed(abs >= 9.95e6 ? 0 : 1)}M`;
  if (abs >= 1e3) return `${sign}RON ${Math.round(abs / 1e3)}K`;
  return `${sign}RON ${Math.round(abs)}`;
}

export function dollars(n: number, lang: Lang): string {
  return lang === "ro" ? roUsd(n) : `$${n.toFixed(2)}`;
}

export function pct(ratio: number, lang: Lang, digits = 0): string {
  return lang === "ro" ? roPercent(ratio, { digits }) : `${(ratio * 100).toFixed(digits)}%`;
}

export function daysAgo(d: number, lang: Lang): string {
  if (d === 0) return lang === "ro" ? "azi" : "today";
  if (d === 1) return lang === "ro" ? "ieri" : "yesterday";
  return lang === "ro" ? `acum ${d} zile` : `${d} days ago`;
}

export function duration(s: number, lang: Lang): string {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return lang === "ro" ? `${m} min ${r} s` : `${m}m ${r}s`;
}
