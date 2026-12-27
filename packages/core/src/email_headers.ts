/**
 * Gmail message headers and attachments (from agent-vali's email_extract).
 * Pure: the Convex jobs do the reading.
 */
import type { GmailPart } from "./email_body";

export type GmailHeader = { name: string; value: string };

export function headerValue(headers: GmailHeader[] | undefined, name: string): string | null {
  const want = name.toLowerCase();
  const h = (headers ?? []).find((x) => x.name.toLowerCase() === want);
  return h ? h.value : null;
}

/** Splits an address list on commas outside quotes and angle brackets. */
export function splitAddresses(raw: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  let angle = false;
  for (const ch of raw) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "<" && !quoted) angle = true;
    else if (ch === ">" && !quoted) angle = false;
    if (ch === "," && !quoted && !angle) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** `"Ion Popescu" <ion@mondial.example.com>` → { name, email }. Takes the first address of a list. */
export function parseAddress(raw: string | null): { name: string | null; email: string } {
  if (!raw) return { name: null, email: "" };
  const first = splitAddresses(raw)[0] ?? raw;
  const m = /^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/.exec(first);
  if (m) {
    const name = (m[1] ?? "").trim().replace(/\\"/g, '"');
    return { name: name || null, email: (m[2] ?? "").trim().toLowerCase() };
  }
  return { name: null, email: first.trim().toLowerCase() };
}

export type Attachment = { filename: string; mimeType: string; size: number; attachmentId: string | null; inlineData: string | null };

/** Every attachment in a `format=full` payload, with what's needed to download it. */
export function gmailAttachments(payload: GmailPart | undefined): Attachment[] {
  const out: Attachment[] = [];
  const walk = (p: GmailPart) => {
    if (p.filename) {
      out.push({
        filename: p.filename,
        mimeType: (p.mimeType ?? "application/octet-stream").toLowerCase(),
        size: p.body?.size ?? 0,
        attachmentId: p.body?.attachmentId ?? null,
        inlineData: p.body?.data ?? null,
      });
    }
    for (const c of p.parts ?? []) walk(c);
  };
  if (payload) walk(payload);
  return out;
}

/** What the quote reader can use: PDF, images, spreadsheets, plain text. */
export type AttachmentKind = "pdf" | "image" | "xlsx" | "text" | "other";

export function attachmentKind(a: Pick<Attachment, "filename" | "mimeType">): AttachmentKind {
  const name = a.filename.toLowerCase();
  const type = a.mimeType;
  if (type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (/^image\/(png|jpe?g|gif|webp)$/.test(type) || /\.(png|jpe?g|gif|webp)$/.test(name)) return "image";
  if (type.includes("spreadsheetml") || name.endsWith(".xlsx")) return "xlsx";
  if (type === "text/csv" || type === "text/plain" || /\.(csv|txt|tsv)$/.test(name)) return "text";
  return "other";
}

/** The logos Outlook and Gmail attach from a signature ("image001.png", a few KB): not a document. */
export const isSignatureImage = (a: Pick<Attachment, "filename" | "size">) => a.size < 30 * 1024 && /^(image\d+|outlook-[\w-]+)\.(png|jpe?g|gif)$/i.test(a.filename);

/** Image media type Claude accepts, from the type or the file name. */
export function imageMediaType(a: Pick<Attachment, "filename" | "mimeType">): "image/png" | "image/jpeg" | "image/gif" | "image/webp" {
  const s = `${a.mimeType} ${a.filename.toLowerCase()}`;
  if (/png/.test(s)) return "image/png";
  if (/gif/.test(s)) return "image/gif";
  if (/webp/.test(s)) return "image/webp";
  return "image/jpeg";
}
