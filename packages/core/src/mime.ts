/**
 * An email as RFC 5322 / MIME, plain or with an HTML version next to it, for Gmail's messages.send (`raw`,
 * base64url). UTF-8 throughout, so Romanian diacritics survive. Pure.
 */

export type MimeInput = {
  from: { email: string; name?: string | null };
  to: { email: string; name?: string | null };
  subject: string;
  text: string;
  /** The same message with formatting, shown by programs that can. */
  html?: string | null;
  /** Our own Message-ID, so replies can be matched by In-Reply-To. */
  messageId: string;
  /** The Message-ID this one answers (M9: the order email follows the price request). */
  inReplyTo?: string | null;
  date?: Date;
};

const SAFE_HEADER = /^[\x20-\x7E]*$/;

function utf8Base64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** RFC 2047 for anything outside printable ASCII. Header injection: CR/LF never get through. */
export function encodeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ").trim();
  return SAFE_HEADER.test(clean) ? clean : `=?UTF-8?B?${utf8Base64(clean)}?=`;
}

function address(a: { email: string; name?: string | null }): string {
  const email = a.email.replace(/[\r\n<>,;"\s]/g, "");
  if (!/^[^@]+@[^@]+$/.test(email)) throw new Error(`Adresă invalidă: ${email}`);
  if (!a.name?.trim()) return email;
  const name = a.name.replace(/[\r\n"]+/g, " ").trim();
  return `${SAFE_HEADER.test(name) ? `"${name}"` : encodeHeader(name)} <${email}>`;
}

/** `<random@domain>` for a sender address. */
export function newMessageId(fromEmail: string, random: string): string {
  const domain = fromEmail.slice(fromEmail.lastIndexOf("@") + 1).replace(/[^a-z0-9.-]/gi, "") || "agent-vali.local";
  return `<${random.replace(/[^a-z0-9]/gi, "").slice(0, 40)}.av@${domain}>`;
}

export function buildMime(m: MimeInput): string {
  const part = (type: string, content: string) => [
    `Content-Type: ${type}; charset="UTF-8"`,
    "Content-Transfer-Encoding: base64",
    "",
    (utf8Base64(content.replace(/\r?\n/g, "\r\n")).match(/.{1,76}/g) ?? []).join("\r\n"),
  ];
  // Both bodies are base64, so the "=_" in the boundary can't appear in them.
  const boundary = `=_av_${m.messageId.replace(/[^a-z0-9]/gi, "").slice(0, 50)}`;
  return [
    `From: ${address(m.from)}`,
    `To: ${address(m.to)}`,
    `Subject: ${encodeHeader(m.subject)}`,
    `Message-ID: ${m.messageId.replace(/[\r\n]/g, "")}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${m.inReplyTo.replace(/[\r\n]/g, "")}`, `References: ${m.inReplyTo.replace(/[\r\n]/g, "")}`] : []),
    `Date: ${(m.date ?? new Date()).toUTCString()}`,
    "MIME-Version: 1.0",
    ...(m.html
      ? [
          `Content-Type: multipart/alternative; boundary="${boundary}"`,
          "",
          // The last version is the one mail programs prefer.
          `--${boundary}`,
          ...part("text/plain", m.text),
          `--${boundary}`,
          ...part("text/html", m.html),
          `--${boundary}--`,
        ]
      : part("text/plain", m.text)),
  ].join("\r\n");
}

/** Gmail wants the whole message as base64url. */
export function toBase64Url(raw: string): string {
  return utf8Base64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
