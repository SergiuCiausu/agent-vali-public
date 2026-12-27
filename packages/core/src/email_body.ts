/**
 * Plain text from a Gmail `format=full` message payload, for summarising
 * (email-resume-plan.md, step 3). Pure: no I/O, works in Node and Convex.
 */

export type GmailPart = {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
};

/** Gmail body data is base64url-encoded UTF-8. */
export function decodeBase64Url(data: string): string {
  const b64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

function walk(part: GmailPart, out: { plain: string[]; html: string[]; attachments: string[] }): void {
  const type = (part.mimeType ?? "").toLowerCase();
  if (part.filename) {
    out.attachments.push(part.filename);
    return;
  }
  if (part.parts?.length) {
    for (const p of part.parts) walk(p, out);
    return;
  }
  const data = part.body?.data;
  if (!data) return;
  if (type === "text/plain") out.plain.push(decodeBase64Url(data));
  else if (type === "text/html") out.html.push(decodeBase64Url(data));
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

// --- hidden HTML (replies-realtime-plan.md, C3) -------------------------------------------

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/** Inline styles a person reading the email can't see through. */
function hiddenStyle(style: string): boolean {
  const s = style.toLowerCase().replace(/\s+/g, "");
  const zero = "0(?:\\.0+)?(?:[a-z%]+)?(?:;|$|!)";
  return /(^|;)display:none/.test(s)
    || /(^|;)visibility:hidden/.test(s)
    || /(^|;)mso-hide:all/.test(s)
    || new RegExp(`(^|;)opacity:${zero}`).test(s)
    || new RegExp(`(^|;)font-size:${zero}`).test(s)
    || (new RegExp(`(^|;)(max-)?height:${zero}`).test(s) && /overflow:hidden/.test(s));
}

/** An opening tag's attributes that hide the element: the `hidden` attribute, aria-hidden, or a hiding style. */
function hiddenAttrs(attrs: string): boolean {
  const style = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  if (style && hiddenStyle(style[1] ?? style[2] ?? "")) return true;
  // Attribute names only, so "overflow: hidden" inside a style doesn't count as the `hidden` attribute.
  const bare = attrs.replace(/"[^"]*"|'[^']*'/g, '""');
  return /(?:^|\s)hidden(?=\s|=|\/|$)/i.test(bare) || /(?:^|\s)aria-hidden\s*=\s*["']?true\b/i.test(attrs);
}

/** Where the element opened before `from` ends, counting nested tags of the same name. Unclosed: the rest of the document, as a browser would hide it. */
function closeOf(html: string, name: string, from: number): number {
  const re = new RegExp(`<(/?)${name}\\b[^>]*>`, "gi");
  re.lastIndex = from;
  let depth = 1;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[1]) depth--;
    else if (!/\/\s*>$/.test(m[0])) depth++;
    if (depth === 0) return m.index + m[0].length;
  }
  return html.length;
}

/**
 * The HTML without what a reader can't see: comments, and elements hidden by `hidden`,
 * aria-hidden or an inline style (display:none, visibility:hidden, zero size or opacity,
 * mso-hide). Hidden text is where instructions for the model get planted. Best effort:
 * text coloured like its background still gets through, and the plain/HTML comparison in
 * messageText() is the second check.
 */
export function dropHidden(html: string): string {
  let s = html.replace(/<!--[\s\S]*?-->/g, " ");
  const open = /<([a-z][a-z0-9-]*)\b([^>]*)>/gi;
  for (let m = open.exec(s), guard = 0; m && guard < 10_000; m = open.exec(s), guard++) {
    if (!hiddenAttrs(m[2] ?? "")) continue;
    const name = m[1]!.toLowerCase();
    const after = m.index + m[0].length;
    const end = VOID_TAGS.has(name) || /\/\s*$/.test(m[2] ?? "") ? after : closeOf(s, name, after);
    s = `${s.slice(0, m.index)} ${s.slice(end)}`;
    open.lastIndex = m.index;
  }
  return s;
}

export function htmlToText(html: string): string {
  return dropHidden(html)
    .replace(/<(script|style|head|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return Number.isFinite(n) ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Cuts the quoted history a reply carries ("On … wrote:", Outlook's
 * "-----Original Message-----" / "From: … Sent:", Romanian "În … a scris:",
 * and runs of "> " lines). The thread is summarised message by message.
 */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const markers = [
    /^\s*On .{4,200}wrote:\s*$/i,
    /^\s*(Î|I)n .{4,200}a scris:\s*$/i,
    /^\s*Le .{4,200}a écrit\s*:\s*$/i,
    /^\s*Am .{4,200}schrieb .{0,100}:\s*$/i,
    /^\s*-{2,}\s*(Original Message|Mesaj original|Forwarded message|Mesaj redirecționat)\s*-{2,}\s*$/i,
    /^\s*_{10,}\s*$/,
  ];
  let cut = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (markers.some((m) => m.test(line))) { cut = i; break; }
    // Outlook: "From: X" followed within 4 lines by "Sent:" / "Trimis:"
    if (/^\s*(From|De la):\s/i.test(line) && lines.slice(i + 1, i + 5).some((l) => /^\s*(Sent|Date|Trimis|Data):\s/i.test(l))) { cut = i; break; }
  }
  const kept = lines.slice(0, cut);
  // Drop trailing "> quoted" blocks that came without a marker.
  while (kept.length && /^\s*(>|$)/.test(kept[kept.length - 1] ?? "")) kept.pop();
  const out = kept.join("\n").trim();
  return out || text.trim(); // a pure forward: keep the forwarded text
}

export type MessageText = {
  text: string;
  attachments: string[];
  truncated: boolean;
  /**
   * C3: the plain-text part (what the model reads) says things the visible HTML (what a
   * person sees in Gmail) doesn't. A classic way to show a person one email and the model
   * another.
   */
  mismatch: boolean;
};

/** Upper bound on characters sent per email; long newsletters are cut, and the model is told. */
export const MAX_BODY_CHARS = 20_000;

/** Words of 3+ letters or digits, folded, links left out (plain parts spell out URLs that HTML hides behind link text). */
function wordSet(text: string): Set<string> {
  const folded = text.replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  return new Set(folded.match(/[\p{L}\p{N}]{3,}/gu) ?? []);
}

/** Words in the plain part that a reader of the HTML part never sees. */
export function plainOnlyWords(plain: string, html: string): string[] {
  const seen = wordSet(htmlToText(html));
  return [...wordSet(plain)].filter((w) => !seen.has(w));
}

/** At least this many unseen words, making up this share of the plain part, is a mismatch. */
const MISMATCH_MIN_WORDS = 5;
const MISMATCH_SHARE = 0.15;

export function isMismatch(plain: string, html: string): boolean {
  const extra = plainOnlyWords(plain, html).length;
  const total = wordSet(plain).size;
  return extra >= MISMATCH_MIN_WORDS && total > 0 && extra / total > MISMATCH_SHARE;
}

function readParts(payload: GmailPart | undefined, quotes: "strip" | "keep", maxChars: number): MessageText {
  const out = { plain: [] as string[], html: [] as string[], attachments: [] as string[] };
  if (payload) walk(payload, out);
  const plain = out.plain.join("\n\n");
  const html = out.html.join("\n");
  const raw = out.plain.length ? plain : htmlToText(html);
  const text = quotes === "strip" ? stripQuoted(raw) : raw.trim();
  const truncated = text.length > maxChars;
  const mismatch = out.plain.length > 0 && out.html.length > 0 && isMismatch(stripQuoted(plain), html);
  return { text: truncated ? text.slice(0, maxChars) : text, attachments: out.attachments, truncated, mismatch };
}

export function messageText(payload: GmailPart | undefined, maxChars = MAX_BODY_CHARS): MessageText {
  return readParts(payload, "strip", maxChars);
}

/**
 * The same text with the quoted thread kept, for showing a reply in full (A5). Still the
 * text Claude would read: plain part first, hidden HTML dropped.
 */
export function messageFullText(payload: GmailPart | undefined, maxChars = MAX_BODY_CHARS): MessageText {
  return readParts(payload, "keep", maxChars);
}

const MAX_HTML_CHARS = 300_000;

/** The HTML alternative, if any, for the "Original" view. */
export function messageBodies(payload: GmailPart | undefined): { html: string | null; htmlTruncated: boolean } {
  const out = { plain: [] as string[], html: [] as string[], attachments: [] as string[] };
  if (payload) walk(payload, out);
  if (!out.html.length) return { html: null, htmlTruncated: false };
  const html = out.html.join("\n");
  return { html: html.slice(0, MAX_HTML_CHARS), htmlTruncated: html.length > MAX_HTML_CHARS };
}

/**
 * Wraps email HTML for a sandboxed iframe (srcdoc). The iframe's sandbox stops
 * scripts; this CSP stops remote images, tracking pixels, fonts and frames.
 * `images`: only for the user's own signature, which has a logo.
 */
export function emailDocument(html: string, { images = false }: { images?: boolean } = {}): string {
  const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${images ? " https:" : ""}; font-src data:`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><style>body{margin:12px;font:14px/1.5 system-ui,sans-serif;color:#111;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
}
