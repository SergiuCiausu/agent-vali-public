# Agent Vali: lead discovery

The lead discovery pipeline from Agent Vali, a sales assistant I built for an industrial B2B company in Romania. It finds manufacturing companies from public financial data, checks who they are against the tax authority, scores them against an ideal customer profile and then looks for the right people to contact, spending money only on companies that already passed every free filter.

**Live demo:** https://demo-agent-vali.netlify.app (made-up data, no login) · Full source available to recruiters on request.

## What it does

- **Finds companies from open data.** The Ministry of Finance publishes every company's yearly balance sheet. The pipeline imports it, keeps manufacturers (CAEN 10 to 33) with at least 10 employees, and fills in name, county and VAT status from ANAF, the tax authority.
- **Filters and scores them.** Filters by industry code, county, size, turnover and profit, saved as reusable presets. Each lead gets an ICP score and a tier (hot, warm, cold) from its size, financial trend, VAT status and the roles of the contacts found so far. Every point of the score has a reason the UI can show.
- **Finds the people.** For each lead it searches the company site, LinkedIn (through search engines), job ads and the public procurement system (SEAP), guesses email addresses from name patterns and verifies them, and only then buys the administrator list from a paid register.
- **Researches one contact on request.** Collects what a person has made public, drops documents about someone else with the same name, and writes a short profile where every claim quotes a source that was checked.

## Tech stack

TypeScript everywhere. Convex for the database, actions and scheduled jobs. Claude (Haiku for extraction, Sonnet for summaries) through the Anthropic SDK, with structured output checked by Zod. Vitest for tests. The demo is Vite, React 19 and Tailwind 4. pnpm workspaces.

## Architecture

```mermaid
flowchart LR
  MFP[MFP open data<br/>yearly balance sheets] --> F{Filters<br/>CAEN, county,<br/>size, money}
  F --> ANAF[ANAF<br/>name, county, VAT]
  ANAF --> ICP[ICP score<br/>and tier]
  ICP --> CD[Contact discovery]
  CD --> S1[Company site]
  CD --> S2[Search engines<br/>with quotas]
  CD --> S3[Job ads, SEAP]
  CD --> S4[Email patterns<br/>+ verification]
  CD -->|only if still missing| LF[listafirme<br/>paid register]
  CD --> ICP
```

The rules are pure functions in `packages/prospect/core` with their own tests. The Convex actions in `convex/prospect` do the I/O (HTTP calls, caching, quotas, writes) and call those rules, so a command-line run and a server run score and filter a lead the same way.

## Interesting problems

### Free first, pay last

The paid register charges per company, and most companies a filter returns are not worth a lookup. A discovery run (`convex/prospect/actions_discoverMfp.ts`) goes through the free sources in order and only spends a credit on companies that passed all of them, inside a per-run credit cap. Companies already prospected are skipped before ANAF is called, so they don't count against the budget and repeat runs keep finding new ones. ANAF allows one request per second, so lookups are batched (up to 100 tax IDs per call) and the run stops when its call budget is spent.

### The MFP file has no county

The open dataset has financials but no address, so a filter like "companies in Brașov" can't be answered from it directly. Every ANAF lookup writes the county back onto the dataset row, so the index learns about 100 counties per call. A run first takes rows already known to be in the requested county, then looks up unknown rows nationwide, which also teaches the index for later runs.

### Search engines with free quotas

Contact discovery needs many web searches, and the free tiers are small. `convex/prospect/cs_search.ts` runs each search through a list of engines in order (Serper's free signup queries, then Brave's monthly credit), moves to the next engine when one runs out, and says so when all are out. Nothing in this path can spend money. Results are cached for 30 days, and each lead has a query cap, so running discovery again on the same lead costs nothing.

### Is this the same person?

Romanian names are often shared, and registers print them surname first ("POPESCU ION"), so a name match is never enough. `packages/prospect/core/contact_identity.ts` sorts each document into confirmed (the LinkedIn author is the contact, or name and company both appear), probable (name plus title, city or industry, which a model then decides) or rejected. After the model writes the profile, code checks that every item quotes text that is really in the source and drops the ones that don't. Page text is fenced as untrusted input before it reaches the model.

### Scores you can explain

`packages/prospect/core/icp_score.ts` takes optional inputs (contacts, financials, ANAF flags), so a lead with half its data still gets a score, and each point comes with the rule that gave it. The weights and reject rules live in `config/qualification.json`, not in code.

## What's in this repository

This is a showcase version of a private project.

- **Included:**
  - `packages/prospect`: the pipeline rules and their tests.
  - `convex/prospect`: the discovery, scoring and contact actions.
  - `config/`: the public-data config the pipeline reads.
  - `packages/scout`: a supplier-site search and product matcher from the same app.
  - `packages/ui`: the design tokens and shared components.
  - `docs/prospect`: two pipeline docs.
  - `demo/`: the demo app.
- **Kept private:**
  - The rest of the app: the sales pipeline it plugs into, the assistant, the voice interface, the outreach and offer generation.
  - The CRM integration and the database schema.
  - Authentication.
  - The company's own configuration and data.

## Running it

The packages build and test on their own:

```bash
pnpm install
pnpm typecheck
pnpm test        # pipeline rules, scout, and the config checks
pnpm demo        # the demo app on http://localhost:5173
```

The files in `convex/prospect` are an excerpt: they import the private schema, access checks and generated Convex API, so they are here to read, not to run.

## License

All rights reserved. See [LICENSE](LICENSE). Published for viewing and evaluation only.

## Contact

GitHub: [@SergiuCiausu](https://github.com/SergiuCiausu)
