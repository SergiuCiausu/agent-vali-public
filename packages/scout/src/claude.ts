/**
 * Claude for the two AI steps (ai.ts). Same setup as the rest of the app
 * (convex/quoteParse.ts): structured output via betaZodOutputFormat, effort
 * low, server-side refusal fallback. Page text is outside text: sanitized,
 * fenced, and the model is told to treat it as data only.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { fenceUntrusted, sanitizeUntrusted, UNTRUSTED_RULE } from "../../core/src/untrusted.ts";
import type { AiProduct, AiUsage, DomainSearcher, Judgement, MatchJudge, PageReader, SearchHit } from "./ai.ts";
import { normalizeCurrency } from "./extract.ts";
import { sameHost, visibleText } from "./html.ts";

export const SCOUT_MODEL = "claude-opus-5-5";

/** Page text sent to the model, at most. Product pages rarely need more. */
const MAX_PAGE_CHARS = 12_000;

const ProductSchema = z.object({
  isProductPage: z.boolean().describe("true doar dacă pagina prezintă un singur produs (nu o listă, categorie sau pagină de căutare)"),
  title: z.string().nullable().describe("numele produsului, exact ca pe pagină"),
  price: z.number().nullable().describe("prețul de vânzare afișat pentru o unitate de vânzare, ca număr (1.234,56 lei → 1234.56); null dacă nu e afișat"),
  currency: z.string().nullable().describe("RON, EUR, USD…"),
  vatIncluded: z.boolean().nullable().describe("true dacă prețul e cu TVA, false dacă e fără TVA, null dacă pagina nu spune"),
  availability: z.enum(["in_stock", "out_of_stock", "preorder", "on_request"]).nullable(),
  sku: z.string().nullable().describe("codul produsului / cod articol, dacă e afișat"),
  brand: z.string().nullable(),
  packText: z.string().nullable().describe("ce cumperi la prețul ăsta, dacă nu e o bucată: „rolă 100 m”, „set 10 buc”, „sac 25 kg”"),
  leadTimeText: z.string().nullable().describe("termenul de livrare exact cum e scris pe pagină pentru acest produs („Livrare în 2-3 zile lucrătoare”); null dacă nu e scris"),
  leadTimeDays: z.number().nullable().describe("termenul de livrare în zile calendaristice, limita de sus (2-3 zile lucrătoare → 5, 24-48h → 2); null dacă pagina nu spune"),
});

const READ_SYSTEM = `Citești pagina unui produs de pe site-ul unui furnizor din România și extragi prețul afișat.
- Prețul e cel de vânzare pentru o unitate de vânzare (dacă se vinde la rolă, prețul rolei). Când sunt afișate atât preț cu TVA cât și fără TVA, dă-l pe cel fără TVA și pune vatIncluded=false.
- Nu calcula și nu ghici: ce nu e scris pe pagină rămâne null.
- Termenul de livrare: doar cel dat pentru acest produs (nu un banner general al site-ului).
- Dacă pagina nu e despre un singur produs, isProductPage=false.
${UNTRUSTED_RULE}`;

export type ClaudeOptions = {
  client?: Anthropic;
  model?: string;
  onUsage?: (u: AiUsage) => void;
};

function usageOf(purpose: AiUsage["purpose"], u: Anthropic.Beta.BetaUsage | null | undefined, ok: boolean): AiUsage {
  return {
    purpose,
    inputTokens: (u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0),
    outputTokens: u?.output_tokens ?? 0,
    cacheReadTokens: u?.cache_read_input_tokens ?? 0,
    searches: u?.server_tool_use?.web_search_requests ?? 0,
    ok,
  };
}

/** The useful part of a page: title + visible text, without nav/footer noise where it's marked. */
function pageText(html: string): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  const main = /<main\b[\s\S]*?<\/main>/i.exec(html)?.[0] ?? html.replace(/<(header|footer|nav)\b[\s\S]*?<\/\1>/gi, " ");
  return `${visibleText(title)}\n\n${visibleText(main)}`;
}

export function claudeReader(o: ClaudeOptions = {}): PageReader {
  const client = o.client ?? new Anthropic();
  const model = o.model ?? SCOUT_MODEL;
  return {
    async readProduct({ url, html, query }): Promise<AiProduct | null> {
      const text = sanitizeUntrusted(pageText(html), MAX_PAGE_CHARS);
      try {
        const response = await client.beta.messages.parse({
          model,
          max_tokens: 2000,
          system: READ_SYSTEM,
          output_config: { effort: "low", format: betaZodOutputFormat(ProductSchema) },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          messages: [{ role: "user", content: `Căutam: ${sanitizeUntrusted(query, 200)}\nPagina: ${url}\n\n${fenceUntrusted(text)}` }],
        });
        const ok = response.stop_reason !== "refusal" && !!response.parsed_output;
        o.onUsage?.(usageOf("read_page", response.usage, ok));
        if (!ok) return null;
        const p = response.parsed_output!;
        return {
          ...p,
          price: p.price != null && Number.isFinite(p.price) && p.price > 0 ? p.price : null,
          currency: p.currency ? normalizeCurrency(p.currency) : null,
          leadTimeDays: p.leadTimeDays != null && Number.isFinite(p.leadTimeDays) && p.leadTimeDays >= 0 && p.leadTimeDays <= 180 ? Math.ceil(p.leadTimeDays) : null,
        };
      } catch (err) {
        o.onUsage?.(usageOf("read_page", null, false));
        throw err;
      }
    },
  };
}

const JudgeSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      sameProduct: z.enum(["yes", "equivalent", "no"]),
      why: z.string().describe("scurt, în română: ce se potrivește sau ce diferă"),
    }),
  ),
});

const JUDGE_SYSTEM = `Decizi dacă produsele găsite pe site-urile furnizorilor sunt piesa cerută de client.
- "yes": același produs (aceleași specificații; marca, dacă e cerută).
- "equivalent": altă marcă sau alt cod, dar aceleași specificații tehnice care contează, deci poate înlocui piesa.
- "no": altă dimensiune, secțiune, putere, curent, tip sau alt produs (inclusiv accesorii pentru piesă).
Cantitatea din ambalaj (rolă 50 m vs 100 m) nu contează. Când o specificație cerută nu apare la produs, nu presupune că e aceeași: "no" dacă e esențială, altfel "equivalent".
Răspunzi pentru fiecare id primit.
${UNTRUSTED_RULE}`;

export function claudeJudge(o: ClaudeOptions = {}): MatchJudge {
  const client = o.client ?? new Anthropic();
  const model = o.model ?? SCOUT_MODEL;
  return {
    async judge({ piece, candidates }): Promise<Judgement[]> {
      if (!candidates.length) return [];
      const list = candidates
        .map((c) => `id=${c.id} | ${sanitizeUntrusted(c.title ?? "(fără nume)", 300)} | cod: ${sanitizeUntrusted(c.sku ?? "-", 60)} | marcă: ${sanitizeUntrusted(c.brand ?? "-", 60)} | ${c.url}`)
        .join("\n");
      const ask = `Piesa cerută: ${sanitizeUntrusted(piece.description, 300)}\nMarca cerută: ${piece.brand ? sanitizeUntrusted(piece.brand, 60) : "oricare"}\nSpecificații: ${piece.specs ? sanitizeUntrusted(piece.specs, 600) : "-"}`;
      try {
        const response = await client.beta.messages.parse({
          model,
          max_tokens: 4000,
          system: JUDGE_SYSTEM,
          output_config: { effort: "low", format: betaZodOutputFormat(JudgeSchema) },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          messages: [{ role: "user", content: `${ask}\n\nProduse găsite (de pe site-uri):\n${fenceUntrusted(list)}` }],
        });
        const ok = response.stop_reason !== "refusal" && !!response.parsed_output;
        o.onUsage?.(usageOf("judge_match", response.usage, ok));
        if (!ok) return [];
        const ids = new Set(candidates.map((c) => c.id));
        return response.parsed_output!.results.filter((r) => ids.has(r.id));
      } catch (err) {
        o.onUsage?.(usageOf("judge_match", null, false));
        throw err;
      }
    },
  };
}

const SEARCH_SYSTEM =`Cauți pe site-ul unui furnizor paginile de produs care se potrivesc cu ce se caută. Folosește căutarea web; ajung rezultatele, nu e nevoie să le rezumi. La final scrie doar adresele paginilor de produs găsite, una pe rând.
${UNTRUSTED_RULE}`;

/**
 * Web search limited to the supplier's domain. The URLs come from the search
 * results themselves (not from the model's text), so it can't invent pages.
 */
export function claudeSearcher(o: ClaudeOptions & { maxUses?: number } = {}): DomainSearcher {
  const client = o.client ?? new Anthropic();
  const model = o.model ?? SCOUT_MODEL;
  return {
    async search({ domain, query }): Promise<SearchHit[]> {
      const host = domain.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
      try {
        const response = await client.beta.messages.create({
          model,
          max_tokens: 4000,
          system: SEARCH_SYSTEM,
          output_config: { effort: "low" },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          tools: [{ type: "web_search_20260209", name: "web_search", max_uses: o.maxUses ?? 3, allowed_domains: [host] }],
          messages: [{ role: "user", content: `Site: ${host}\nCaut: ${sanitizeUntrusted(query, 200)}` }],
        });
        o.onUsage?.(usageOf("web_search", response.usage, response.stop_reason !== "refusal"));
        const hits = new Map<string, SearchHit>();
        for (const block of response.content) {
          if (block.type !== "web_search_tool_result" || !Array.isArray(block.content)) continue;
          for (const r of block.content) {
            if (r.type !== "web_search_result" || !sameHost(r.url, `https://${host}/`)) continue;
            if (!hits.has(r.url)) hits.set(r.url, { url: r.url, title: r.title ?? null });
          }
        }
        return [...hits.values()];
      } catch (err) {
        o.onUsage?.(usageOf("web_search", null, false));
        throw err;
      }
    },
  };
}
