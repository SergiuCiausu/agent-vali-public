<div align="center">

# Agent Vali

**A sales assistant for an industrial B2B company in Romania.**<br>
It finds new customers in public data, gets prices from suppliers, builds the offer and follows the order to delivery.<br>
You talk to it in a chat, by voice or from a Chrome extension, and every change waits for your confirmation.

[**Live demo**](https://demo-agent-vali.netlify.app) · [What it does](#what-it-does) · [Interesting problems](#interesting-problems) · [Running it](#running-it)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React 19](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Convex](https://img.shields.io/badge/Convex-EE342F)
![Tailwind 4](https://img.shields.io/badge/Tailwind_4-0B1120?logo=tailwindcss&logoColor=38BDF8)
![Claude](https://img.shields.io/badge/Claude-D97757?logo=anthropic&logoColor=white)
![Tests](https://img.shields.io/badge/tests-861_passing-157147)
![License](https://img.shields.io/badge/license-all_rights_reserved-625a52)

<a href="https://demo-agent-vali.netlify.app"><img src="docs/screenshots/voice.png" alt="Voice home of the demo: a glowing ring, today's figures and suggested commands" width="900"></a>

<sub>The demo runs the real rules on made-up data, in English and Romanian, with no login.</sub>

</div>

## What it does

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://demo-agent-vali.netlify.app/#/leads"><img src="docs/screenshots/leads.png" alt="Leads list with filters, ICP tiers and financials"></a>
      <h3>Finds customers in open data</h3>
      Imports the Ministry of Finance's yearly balance sheets, keeps manufacturers with 10+ employees, checks each one at ANAF (the tax authority) and scores it hot, warm or cold. Every point of the score has a reason the UI shows. Then it looks for the people: company site, job ads, public tenders and email patterns, and only at the end a paid register.
    </td>
    <td width="50%" valign="top">
      <a href="https://demo-agent-vali.netlify.app/#/deals"><img src="docs/screenshots/opportunities.png" alt="Opportunities board, one column per stage"></a>
      <h3>Quotes, offer, orders</h3>
      Supplier prices arrive by email, phone or from a website, in lei, euro or dollars, per piece, pack or roll. They're put on one footing and ranked four ways (recommended, cheapest, fastest, single supplier). The offer gets margins, transport and VAT; orders get working-day deadlines that know Romanian public holidays.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://demo-agent-vali.netlify.app/#/"><img src="docs/screenshots/today.png" alt="The Today page: new opportunities, what to send and what to check"></a>
      <h3>Talks Romanian</h3>
      Fixes the client and brand names the browser's speech recognition gets wrong, decides when you've finished talking, and reads answers back in a way that sounds right. Risky actions wait for a spoken "da, Vali".
    </td>
    <td width="50%" valign="top">
      <a href="https://demo-agent-vali.netlify.app/#/assistant"><img src="docs/screenshots/assistant.png" alt="The chat answering 'What do I have to do today?' with a card"></a>
      <h3>Answers with cards</h3>
      The chat answers with cards you can act on (today's tasks, a deal board, quote comparisons) and asks before it writes anything. The same chat runs in a Chrome extension on any site.
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <a href="https://demo-agent-vali.netlify.app/#/monitor-ai"><img src="docs/screenshots/ai-monitor.png" alt="AI monitor: answer time, context size, tools and flagged turns"></a>
      <h3>Keeps the assistant honest</h3>
      Secrets are stripped before text reaches the model, text from outside is fenced as untrusted, and an AI monitor shows each turn's timing, context, difficulty and tools, and flags any change that came after suspect text.
    </td>
  </tr>
</table>

## How it fits together

```mermaid
flowchart LR
  subgraph Leads[Lead discovery]
    MFP[MFP open data] --> F{Filters} --> ANAF[ANAF check] --> ICP[ICP score] --> CD[Contact discovery]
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

The business rules are pure functions with their own tests: `packages/prospect/core` for lead discovery, `packages/core` for everything else. Convex functions do the I/O (HTTP calls, caching, quotas, writes) and call those rules, so a script, a server action and the demo all get the same answer.

**Stack:** TypeScript throughout · Convex for the database, actions and scheduled jobs · Claude through the Anthropic SDK (Haiku for extraction, Sonnet for summaries, the chat model picked by the user), output checked with Zod · React 19 and Tailwind 4 · WXT for the extension · Vitest · pnpm workspaces.

## Interesting problems

#### Free first, pay last
The paid register charges per company, and most companies a filter returns aren't worth a lookup. A discovery run goes through the free sources in order and spends a credit only on companies that passed all of them, inside a per-run cap. Companies already prospected are skipped before ANAF is called, and ANAF lookups are batched (up to 100 tax IDs per call, one call per second).
→ [`convex/prospect/actions_discoverMfp.ts`](convex/prospect/actions_discoverMfp.ts)

#### The MFP file has no county
The open dataset has financials but no address, so "companies in Brașov" can't be answered from it. Every ANAF lookup writes the county back onto the dataset row, so the index learns about 100 counties per call, and later runs start from rows already known to be in the right county.
→ [`convex/prospect/actions_discoverMfp.ts`](convex/prospect/actions_discoverMfp.ts)

#### Search engines with free quotas
Contact discovery needs many searches and the free tiers are small. Each search goes through a list of engines, moving to the next when a quota runs out. Nothing in this path can spend money; results are cached for 30 days and each lead has a query cap.
→ [`convex/prospect/cs_search.ts`](convex/prospect/cs_search.ts)

#### Is this the same person?
Romanian names repeat, and registers print them surname first ("POPESCU ION"), so a name match is never enough. Each document is sorted into confirmed, probable (a model decides) or rejected. After the model writes a profile, code checks that every item quotes text really in the source and drops the ones that don't.
→ [`packages/prospect/core/contact_identity.ts`](packages/prospect/core/contact_identity.ts)

#### Comparing prices that don't compare
€4.20 per metre without VAT, 980 lei for a 100 m roll with VAT, and a website price with transport charged once per order. Each is converted to lei at the central bank rate, without VAT (flagged when VAT wasn't stated), to the piece's own unit and whole packs, with each supplier's transport spread over the pieces it priced. The options then count transport once per supplier actually used.
→ [`packages/core/src/compare_quotes.ts`](packages/core/src/compare_quotes.ts) · [`rank_quotes.ts`](packages/core/src/rank_quotes.ts)

#### Speech recognition that doesn't know your customers
Chrome's Romanian recognition hears "grand fos" for Grundfos and drops diacritics. A lexicon built from the app's own clients, suppliers and brands folds words phonetically (ș/s, w/v, ph/f, case endings such as "-ului"), picks the best of the recognizer's alternatives and corrects the name, with an edit-distance limit that grows with word length. A second module decides when you've finished talking, because Chrome stops at the first short pause.
→ [`packages/core/src/voice_lexicon.ts`](packages/core/src/voice_lexicon.ts) · [`voice_turn.ts`](packages/core/src/voice_turn.ts)

#### An assistant that reads other people's email
Supplier replies and web pages go into the model's context, and any of them could carry instructions. Outside text is fenced so it can't close its own block; credentials are stripped by shape or label ("parola: …") while product codes and IBANs stay; each turn records its injection signals, and a write that followed untrusted input is flagged. Difficulty scores are plain arithmetic on what the turn did, so the text being scored can't steer them.
→ [`untrusted.ts`](packages/core/src/untrusted.ts) · [`secrets.ts`](packages/core/src/secrets.ts) · [`ai_turn.ts`](packages/core/src/ai_turn.ts) · [`convex/aiMonitor.ts`](convex/aiMonitor.ts)

#### Scores you can explain
The ICP score takes optional inputs, so a lead with half its data still gets a score, and every point comes with the rule that gave it. Weights and reject rules live in config, not code.
→ [`packages/prospect/core/icp_score.ts`](packages/prospect/core/icp_score.ts) · [`config/qualification.json`](config/qualification.json)

## The ML project: which companies stop filing?

Agent Vali's lead discovery reads the same public balance sheets, so the ML side lives here too, on open data only. [`ml/`](ml) predicts which Romanian companies will stop filing for two years (closed, struck off or dormant) from 8.1M filings, 2016–2025. On the 2023 test year, gradient boosting (scikit-learn) reaches PR-AUC 0.160 against 0.122 for a tuned logistic regression and 0.044 for random. In the riskiest 1%, one company in three stops filing. The label was checked against ANAF's register, and the split is by time. The deploy is built for AWS (S3 and Athena, a SageMaker training job, versions in the Model Registry, batch scoring with Batch Transform) and orchestrated by Airflow. A live demo page runs the model in the browser and checks itself against Python.
→ [`ml/README.md`](ml/README.md) · [`ml/PLAN.md`](ml/PLAN.md)

## What's in this repository

| Folder | What it holds | Tests |
|---|---|---|
| [`packages/core`](packages/core) | Quotes, offers, orders, working days, voice, chat and AI safety rules | 398 |
| [`packages/prospect`](packages/prospect) | Lead discovery rules: filters, ICP score, contact identity, email patterns | 204 |
| [`packages/scout`](packages/scout) | Supplier-site search and product matching | 203 |
| [`config`](config) | Qualification weights, presets and their checks | 56 |
| [`packages/ai-ui`](packages/ai-ui) | The chat UI: streaming chat, confirmation popup, result cards | |
| [`apps/extension`](apps/extension) | The Chrome extension (WXT): the chat panel on any site, in a closed shadow root | |
| [`packages/ui`](packages/ui) | Design tokens and shared components | |
| [`convex`](convex) | Server excerpts: lead discovery, AI monitor, read-only mode, quote comparison, supplier web scout | |
| [`demo`](demo) | The demo app (Vite + React) | |
| [`ml`](ml) | Python: the company-closure model on public data, and its AWS + Airflow pipeline | 14 |

<details>
<summary><b>What's kept private</b></summary>

<br>

This is a showcase version of a private project. Not included:

- The CRM integration, the sales pipeline it syncs with, and the database schema.
- The assistant's prompts and tool definitions, and the web app around the chat.
- Authentication, email sending, and the company's own data and configuration.

The demo's pages copy the real app's layout, but their data is invented and nothing leaves the browser.
</details>

## Running it

```bash
pnpm install
pnpm typecheck
pnpm test             # rules, scout and the config checks
pnpm demo             # the demo app on http://localhost:5173
pnpm build:extension  # the Chrome extension (needs the web app to talk to)
```

The ML project runs in Python on its own: see [`ml/README.md`](ml/README.md#running-it).

> [!NOTE]
> The files in `convex/` are an excerpt: they import the private schema, access checks and generated Convex API, so they're here to read, not to run. The chat UI and the extension build, but they need the private web app behind them to answer.

## License

All rights reserved. See [LICENSE](LICENSE). Published for viewing and evaluation only. Full source available to recruiters on request.

**Contact:** [@SergiuCiausu](https://github.com/SergiuCiausu) on GitHub
