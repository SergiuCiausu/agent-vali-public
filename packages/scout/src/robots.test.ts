import { describe, expect, it } from "vitest";
import { isAllowed, parseRobots } from "./robots.ts";

describe("robots", () => {
  const txt = `
User-agent: Googlebot
Disallow: /

User-agent: *
Disallow: /cart
Disallow: /*?filter=
Allow: /cart/public
Crawl-delay: 2
Sitemap: https://ex.ro/sitemap_index.xml
`;
  const r = parseRobots(txt, "AgentValiScout/0.1");

  it("uses the * group for an unknown agent", () => {
    expect(isAllowed(r, "https://ex.ro/produs/cablu")).toBe(true);
    expect(isAllowed(r, "https://ex.ro/cart")).toBe(false);
    expect(r.crawlDelaySec).toBe(2);
    expect(r.sitemaps).toEqual(["https://ex.ro/sitemap_index.xml"]);
  });
  it("longest match wins, wildcards work", () => {
    expect(isAllowed(r, "https://ex.ro/cart/public/x")).toBe(true);
    expect(isAllowed(r, "https://ex.ro/cabluri?filter=3x2.5")).toBe(false);
  });
  it("a group naming our agent replaces *", () => {
    const own = parseRobots("User-agent: *\nDisallow: /\n\nUser-agent: AgentValiScout\nDisallow: /admin", "AgentValiScout/0.1");
    expect(isAllowed(own, "https://ex.ro/produs")).toBe(true);
    expect(isAllowed(own, "https://ex.ro/admin")).toBe(false);
  });
  it("Disallow everything", () => {
    expect(isAllowed(parseRobots("User-agent: *\nDisallow: /", "x"), "https://ex.ro/a")).toBe(false);
  });
});
