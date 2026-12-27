import { describe, expect, it } from "vitest";
import { cleanOutreachItems, outreachIssues, OUTREACH_MAX_ITEMS, type IssueInput } from "./outreach_rules";

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const base: IssueInput = { id: "a", to: "a@x.ro", excluded: false, status: "draft", renderErrors: [], askedOnDeal: false, staleEdit: false, lastAskedAt: null };

describe("cleanOutreachItems", () => {
  it("cleans like the deal's pieces and keeps the part code", () => {
    expect(cleanOutreachItems([{ description: "  Pompă  3 kW ", qty: "2,5", unit: "buc", code: "  CR 3-29 " }, { description: " " }, { description: "Vană", qty: -1 }])).toEqual([
      { description: "Pompă 3 kW", qty: 2.5, unit: "buc", specs: null, code: "CR 3-29" },
      { description: "Vană", qty: null, unit: null, specs: null, code: null },
    ]);
  });

  it("caps the number of pieces", () => {
    expect(cleanOutreachItems(Array.from({ length: 60 }, (_, i) => ({ description: `p${i}` })))).toHaveLength(OUTREACH_MAX_ITEMS);
  });
});

describe("outreachIssues", () => {
  it("blocks a missing address and template errors", () => {
    const r = outreachIssues([{ ...base, to: null, renderErrors: ["Lipsește valoarea pentru {{piese}}."] }], NOW);
    expect(r.a!.blocking).toEqual(["Furnizorul nu are adresă de email.", "Lipsește valoarea pentru {{piese}}."]);
  });

  it("blocks the second supplier with the same address, case-insensitively", () => {
    const r = outreachIssues([base, { ...base, id: "b", to: " A@X.ro " }], NOW);
    expect(r.a!.blocking).toEqual([]);
    expect(r.b!.blocking).toEqual(["Adresa a@x.ro e deja la alt furnizor din listă."]);
  });

  it("ignores excluded emails, also for duplicate addresses", () => {
    const r = outreachIssues([{ ...base, excluded: true, to: null }, { ...base, id: "b" }], NOW);
    expect(r.a).toEqual({ blocking: [], warnings: [] });
    expect(r.b!.blocking).toEqual([]);
  });

  it("ignores emails already out", () => {
    expect(outreachIssues([{ ...base, status: "sent", to: null }], NOW).a).toEqual({ blocking: [], warnings: [] });
  });

  it("warns about a request on the same deal and a recent ask", () => {
    expect(outreachIssues([{ ...base, askedOnDeal: true, lastAskedAt: NOW - 3 * DAY - 1 }], NOW).a!.warnings).toEqual([
      "I-ai cerut deja ofertă pe această oportunitate.",
      "I-ai cerut ofertă acum 3 zile.",
    ]);
    expect(outreachIssues([{ ...base, lastAskedAt: NOW - 1000 }], NOW).a!.warnings).toEqual(["I-ai cerut ofertă azi."]);
    expect(outreachIssues([{ ...base, lastAskedAt: NOW - DAY }], NOW).a!.warnings).toEqual(["I-ai cerut ofertă ieri."]);
    expect(outreachIssues([{ ...base, lastAskedAt: NOW - 7 * DAY }], NOW).a!.warnings).toEqual([]);
  });
});
