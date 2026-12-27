/**
 * URL checks for addresses that came from outside: scraped pages, AI answers,
 * provider data. No Node imports, so Convex and client components can use this.
 */

const BLOCKED_HOST = /(^|\.)(localhost|local|internal|intranet|lan|home|corp)$/i;

function isPrivateIpv4(host: string): boolean {
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19));
}

function isPrivateIpv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "::" || h === "::1" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h)) return true;
  // URL normalises ::ffff:127.0.0.1 to hex, so any IPv4-mapped address is refused.
  return h.startsWith("::ffff:") || h.startsWith("64:ff9b:");
}

/**
 * True only for http(s) on a public-looking host. new URL() has already turned
 * decimal, hex and octal IP spellings into dotted form. It can't see where a
 * name resolves, so a public name pointing at a private address still passes.
 */
export function isPublicWebUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  const host = u.hostname;
  if (!host || !host.includes(".") && !host.startsWith("[")) return false;
  return !BLOCKED_HOST.test(host) && !isPrivateIpv4(host) && !isPrivateIpv6(host);
}

const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "tel:", "mailto:"]);

/**
 * A link target that's safe to put in href, or undefined. React doesn't block
 * javascript: URLs, and these values can come from scraped pages. A value with no
 * scheme, like "linkedin.com/in/x", is treated as https.
 */
export function safeHref(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const value = raw.trim();
  try {
    return SAFE_LINK_PROTOCOLS.has(new URL(value).protocol) ? value : undefined;
  } catch {
    try { return new URL(`https://${value}`).protocol === "https:" ? `https://${value}` : undefined; }
    catch { return undefined; }
  }
}
