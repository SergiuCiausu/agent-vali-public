import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { claudeTranslator, cleanTerms, MAX_TERMS } from "./translate.ts";
import type { AiUsage } from "./ai.ts";

/** A client whose parse() answers with `out` (or a refusal), and records the request. */
function fakeClient(out: { terms: string[] } | "refusal") {
  const sent: Array<Record<string, unknown>> = [];
  const client = {
    beta: {
      messages: {
        parse: async (req: Record<string, unknown>) => {
          sent.push(req);
          return {
            stop_reason: out === "refusal" ? "refusal" : "end_turn",
            parsed_output: out === "refusal" ? null : out,
            usage: { input_tokens: 300, output_tokens: 40 },
          };
        },
      },
    },
  } as unknown as Anthropic;
  return { client, sent };
}

describe("cleanTerms", () => {
  it("drops duplicates, quotes, empty and overlong terms, keeps the order", () => {
    expect(cleanTerms(["„Feuerlöschschlauch”", "feuerlöschschlauch", " ", "Druckschlauch", "ein sehr langer Begriff mit vielen Wörtern"])).toEqual([
      "Feuerlöschschlauch",
      "Druckschlauch",
    ]);
    expect(cleanTerms(["a1", "a2", "a3", "a4", "a5", "a6"])).toHaveLength(MAX_TERMS);
  });
});

describe("claudeTranslator", () => {
  it("asks Haiku for terms in the shop's language and logs the usage", async () => {
    const { client, sent } = fakeClient({ terms: ["Feuerlöschschlauch", "Druckschlauch", "Feuerlöschschlauch"] });
    const usage: AiUsage[] = [];
    const t = claudeTranslator({ client, onUsage: (u) => usage.push(u) });
    expect(await t.terms({ description: "Furtun de pompieri", specs: "DN25" }, "de")).toEqual(["Feuerlöschschlauch", "Druckschlauch"]);
    expect(sent[0]!.model).toBe("claude-haiku-5-5");
    expect(JSON.stringify(sent[0]!.messages)).toContain("germană");
    expect(JSON.stringify(sent[0]!.messages)).toContain("Furtun de pompieri");
    expect(usage).toMatchObject([{ purpose: "translate", inputTokens: 300, outputTokens: 40, ok: true }]);
  });

  it("a refusal gives no terms (the Romanian text is searched instead)", async () => {
    const { client } = fakeClient("refusal");
    expect(await claudeTranslator({ client }).terms({ description: "Furtun" }, "de")).toEqual([]);
  });
});
