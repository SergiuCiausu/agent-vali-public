# Agent Vali

Agent Vali is a sales assistant I built for an industrial B2B company in Romania. A salesperson talks to it in a chat panel, by voice or from a Chrome extension. It finds new customers from public data, gets prices from suppliers, compares them, builds the customer offer and tracks orders until delivery. Every change it makes waits for the user's confirmation.

This repository is the part of it I can share: the lead discovery pipeline, the supplier quote and offer rules, order tracking, Romanian voice control, the AI safety rules, the chat UI and the extension.

**Live demo:** https://demo-agent-vali.netlify.app (made-up data, no login) · Full source available to recruiters on request.

## What it does

- **Finds companies from open data.** The Ministry of Finance publishes every company's yearly balance sheet. The pipeline imports it, keeps manufacturers (CAEN 10 to 33) with at least 10 employees, and fills in name, county and VAT status from ANAF, the tax authority.
- **Filters and scores them.** Filters by industry code, county, size, turnover and profit, saved as reusable presets. Each lead gets an ICP score and a tier (hot, warm, cold) from its size, financial trend, VAT status and the roles of the contacts found so far. Every point of the score has a reason the UI can show.
- **Finds the people.** For each lead it searches the company site, LinkedIn (through search engines), job ads and the public procurement system (SEAP), guesses email addresses from name patterns and verifies them, and only then buys the administrator list from a paid register.
- **Compares supplier quotes.** Prices come in by email, phone, chat or from a supplier's site, in lei, euro or dollars, per piece, per pack or per roll. They are all put on one footing and ranked four ways: recommended, cheapest, fastest and single supplier.
- **Builds the offer and follows the order.** Margin per line, transport spread over the products, VAT, the offer's file name and email. Then one order per supplier, with working-day deadlines that know Romanian public holidays.
- **Understands spoken Romanian.** Corrects the names browser speech recognition gets wrong and turns a sentence into a command.
- **Keeps the assistant safe.** Secrets are stripped before text reaches the model, text from outside is fenced as untrusted, and an AI monitor flags turns where a write followed untrusted input.

## Tech stack

TypeScript everywhere. Convex for the database, actions and scheduled jobs. Claude (Haiku for extraction, Sonnet for summaries, the chat's model chosen by the user) through the Anthropic SDK, with structured output checked by Zod. React 19 and Tailwind 4 for the chat UI, WXT for the Chrome extension. Vitest for tests. The demo is Vite and React. pnpm workspaces.

## Architecture

```mermaid
flowchart LR
  subgraph Leads[Lead discovery]
    MFP[MFP open data] --> F{Filters} --> ANAF[ANAF] --> ICP[ICP score] --> CD[Contact discovery]
  end
  subgraph Supply[Quotes, offer, orders]
    Q[Supplier quotes<br/>email, phone, site] --> CMP[Compare<br/>lei, unit, transport] --> OF[Offer<br/>margin, VAT] --> ORD[Orders<br/>working days]
  end
  subgraph Chat[Assistant]
    EXT[Chrome extension] --> UI[Chat UI<br/>cards, confirmations]
    V[Voice] --> UI
    UI --> G[Guards<br/>secrets, untrusted text] --> M[AI monitor]
  end
```

The business rules are pure functions with their own tests: `packages/prospect/core` for lead discovery and `packages/core` for everything else. The Convex functions do the I/O (HTTP calls, caching, quotas, writes) and call those rules, so a script, a server action and the demo all compute the same result.

## Interesting problems

### Free first, pay last

The paid register charges per company, and most companies a filter returns are not worth a lookup. A discovery run (`convex/prospect/actions_discoverMfp.ts`) goes through the free sources in order and only spends a credit on companies that passed all of them, inside a per-run credit cap. Companies already prospected are skipped before ANAF is called, so repeat runs keep finding new ones. ANAF allows one request per second, so lookups are batched (up to 100 tax IDs per call) and the run stops when its call budget is spent.

### The MFP file has no county

The open dataset has financials but no address, so "companies in Brașov" can't be answered from it directly. Every ANAF lookup writes the county back onto the dataset row, so the index learns about 100 counties per call. A run first takes rows already known to be in the requested county, then looks up unknown rows nationwide, which also teaches the index for later runs.

### Search engines with free quotas

Contact discovery needs many web searches, and the free tiers are small. `convex/prospect/cs_search.ts` runs each search through a list of engines in order, moves to the next one when a quota runs out, and says so when all are out. Nothing in this path can spend money. Results are cached for 30 days, and each lead has a query cap.

### Is this the same person?

Romanian names are often shared, and registers print them surname first ("POPESCU ION"), so a name match is never enough. `packages/prospect/core/contact_identity.ts` sorts each document into confirmed, probable (a model then decides) or rejected. After the model writes the profile, code checks that every item quotes text that is really in the source and drops the ones that don't.

### Comparing prices that don't compare

One supplier quotes €4.20 per metre without VAT, another 980 lei for a 100 m roll with VAT, a third lists a price on its site and charges transport once per order. `packages/core/src/compare_quotes.ts` converts each to lei at the central bank rate, without VAT (and flags prices where VAT wasn't stated), to the piece's own unit and whole packs, and spreads each supplier's transport over the pieces it priced. `rank_quotes.ts` then builds the options, counting transport once per supplier actually used.

### Speech recognition that doesn't know your customers

Chrome's Romanian recognition hears "grand fos" for Grundfos and drops diacritics. `packages/core/src/voice_lexicon.ts` builds a lexicon from the app's own clients, suppliers and brands, folds words phonetically (ș/s, w/v, ph/f, Romanian case endings such as "-ului"), picks the best of the recognizer's alternatives and corrects a misheard name to its real spelling, with an edit-distance limit that grows with the word's length. `voice_turn.ts` decides when the user has finished talking, because Chrome's own end of speech cuts at the first short pause.

### An assistant that reads other people's email

Supplier replies and web pages go into the model's context, and any of them could carry instructions. `packages/core/src/untrusted.ts` fences outside text so it can't close its own block. `secrets.ts` strips credentials by shape or by label ("parola: …") while leaving product codes, AWB numbers and IBANs alone. `ai_turn.ts` and `convex/aiMonitor.ts` record each turn's injection signals and flag a write that came after untrusted input. Difficulty scores are plain arithmetic on what the turn did, so the text being scored can't steer them.

### Scores you can explain

`packages/prospect/core/icp_score.ts` takes optional inputs, so a lead with half its data still gets a score, and each point comes with the rule that gave it. The weights and reject rules live in `config/qualification.json`, not in code.

## What's in this repository

This is a showcase version of a private project.

- **Included:**
  - `packages/prospect`, `convex/prospect`, `config/`, `docs/prospect`: lead discovery.
  - `packages/core`: quotes, offers, orders and delivery, working days, voice, chat and AI safety rules, with tests.
  - `packages/ai-ui`: the chat UI (streaming chat, confirmation popup, result cards).
  - `apps/extension`: the Chrome extension (WXT): a corner button and the chat panel on any site, in a closed shadow root.
  - `packages/scout`: supplier-site search and product matching.
  - `packages/ui`: design tokens and shared components.
  - `convex/`: a few server excerpts (AI monitor, read-only mode, quote comparison, supplier web scout).
  - `demo/`: the demo app.
- **Kept private:**
  - The CRM integration, the sales pipeline it syncs with, and the database schema.
  - The assistant's prompts and tool definitions, and the web app around the chat.
  - Authentication, email sending and the company's own data and configuration.

## Running it

```bash
pnpm install
pnpm typecheck
pnpm test             # rules, scout and the config checks
pnpm demo             # the demo app on http://localhost:5173
pnpm build:extension  # the Chrome extension (needs the web app to talk to)
```

The files in `convex/` are an excerpt: they import the private schema, access checks and generated Convex API, so they are here to read, not to run. The chat UI and the extension build, but they need the private web app behind them to answer.

## License

All rights reserved. See [LICENSE](LICENSE). Published for viewing and evaluation only.

## Contact

GitHub: [@SergiuCiausu](https://github.com/SergiuCiausu)
