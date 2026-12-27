import { describe, expect, it } from "vitest";
import { buildMime, encodeHeader, newMessageId, toBase64Url } from "./mime";

const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

describe("mime", () => {
  it("encodes Romanian subjects and keeps ASCII as is", () => {
    expect(encodeHeader("Cerere de oferta")).toBe("Cerere de oferta");
    const enc = encodeHeader("Cerere de ofertă: pompă");
    expect(enc).toMatch(/^=\?UTF-8\?B\?.+\?=$/);
    expect(decode(enc.slice(10, -2))).toBe("Cerere de ofertă: pompă");
  });

  it("never lets a newline start a new header", () => {
    const raw = buildMime({
      from: { email: "ana@alfa-tehnic.example.com", name: "Ana" },
      to: { email: "oferte@pompe.ro" },
      subject: "Salut\r\nBcc: toti@x.ro",
      text: "Bună ziua,\nvă rog o ofertă.",
      messageId: "<abc.av@alfa-tehnic.example.com>",
      date: new Date("2026-11-21T10:00:00Z"),
    });
    expect(raw).not.toMatch(/\r\nBcc:/);
    expect(raw).toMatch(/^From: "Ana" <ana@alfa-tehnic\.example\.com>\r\nTo: oferte@pompe\.ro\r\n/);
    const body = raw.split("\r\n\r\n")[1]!.replace(/\r\n/g, "");
    expect(decode(body)).toBe("Bună ziua,\r\nvă rog o ofertă.");
  });

  it("sends both versions when there is an HTML one, the plain one first", () => {
    const raw = buildMime({ from: { email: "ana@alfa-tehnic.example.com" }, to: { email: "x@y.ro" }, subject: "x", text: "Bună", html: "<b>Bună</b>", messageId: "<abc.av@alfa-tehnic.example.com>" });
    const boundary = /multipart\/alternative; boundary="([^"]+)"/.exec(raw)![1]!;
    const parts = raw.split(`--${boundary}`);
    expect(parts).toHaveLength(4);
    expect(parts[3]).toBe("--");
    expect(parts[1]).toContain("text/plain");
    expect(decode(parts[1]!.split("\r\n\r\n")[1]!.replace(/\r\n/g, ""))).toBe("Bună");
    expect(parts[2]).toContain("text/html");
    expect(decode(parts[2]!.split("\r\n\r\n")[1]!.replace(/\r\n/g, ""))).toBe("<b>Bună</b>");
  });

  it("refuses a broken address", () => {
    expect(() => buildMime({ from: { email: "ana@alfa-tehnic.example.com" }, to: { email: "nu-e-email" }, subject: "x", text: "y", messageId: "<a@b>" })).toThrow();
  });

  it("makes message ids and base64url", () => {
    expect(newMessageId("ana@alfa-tehnic.example.com", "Ab-12_cd")).toBe("<Ab12cd.av@alfa-tehnic.example.com>");
    expect(toBase64Url("ă?>")).not.toMatch(/[+/=]/);
  });
});
