# Lead generation: what comes from ANAF, MFP and listafirme

Checked against the code on 2026-11-06.

## In short

| Source | Cost | Its job | Gives us |
|---|---|---|---|
| **MFP** | Free | The financial files we download, and where CUIs come from | CUI, CAEN, employees, turnover, profit, and all 20 balance-sheet figures for one year |
| **ANAF `tva`** | Free | Who the company is | Name, address, county, city, CAEN, VAT and inactive status |
| **ANAF `bilant`** | Free | Financial history of one lead | Up to 15 years of balance sheets (10 by default) |
| **listafirme** | Paid | What the free sources don't have | Administrators and website, the only fields bought |

The rule is free first, pay last: credits are only spent on companies that passed every free filter.

## Every input, by source

The tables below list every input by source.

## The sources

### MFP (bilanț open data)

A yearly file from data.gov.ro, `WEB_BL_BS_SL_AN<YEAR>.txt`, loaded into the Convex `mfpCompanies` table by hand with `pnpm orchestrator import-mfp`. New years need their URL added in `src/scripts/import_mfp.ts`.

| Field | Column | Notes |
|---|---|---|
| CUI | | |
| CAEN | | 4 digits; a dropped leading zero is restored |
| Employees | I20 | Average for the year |
| Turnover | I13 | Net, in RON |
| Profit | I18 − I19 | Negative when a loss was filed |
| All indicators | I1 to I20 | Shown on the lead's Sources tab |
| Fiscal year | | A newer filing is never replaced by an older one |

**What's missing:** it has no name, no address and no county. County is added to each row the first time ANAF is asked about it.

**What's filtered out at import:** by default only manufacturing (CAEN 10 to 33) with at least 10 employees is kept. A company outside that is unknown to MFP discovery.

### ANAF `tva` (`PlatitorTvaRest/v9/tva`)

Free, no key, up to 100 CUIs per call and about one call per second. The full answer is saved in `companiesSeed.anafRaw`, and the Sources tab shows all of it, including the trade register number and phone.

| Our field | ANAF field | Notes |
|---|---|---|
| Name | `date_generale.denumire` | |
| Address | `date_generale.adresa` | Kept in `companiesSeed`, not on the lead |
| County | `adresa_sediu_social`, then `adresa_domiciliu_fiscal`, then the address text | Registered office first |
| City | `sdenumire_Localitate`, then `ddenumire_Localitate` | Prefixes such as "Mun." are removed |
| CAEN | `date_generale.cod_CAEN` | |
| VAT status | `inregistrare_scop_Tva.scpTVA` | See "Things to watch" |
| Inactive | `stare_inactiv.statusInactivi` | Stored as `dissolved` |
| Legal form | Parsed from the name | Defaults to SRL |

**What's missing:** it has no people, website or financial figures.

### ANAF `bilant`

The `financials` script calls `webservicesp.anaf.ro/bilant` once per lead per year, about one second per year. It runs by itself for every new lead, and whenever a lead gains or changes its CUI. Leads wait in a queue and one worker fetches them one at a time, because ANAF allows 1 request per second per client. ANAF documents no daily quota. The button on the Financials tab is still there for older leads and refreshes. It stores I1 to I20 for each filed year in the `financials` table. Filed years are never fetched again, and empty years are retried after 30 days.

After a run, the lead's employees, turnover and profit are updated to the best figures available (see "Which figure wins").

This is the same data as MFP, but per lead and over many years. MFP gives one year for every company, so it's what discovery filters on. The script copies the MFP year into `financials` instead of requesting it, and that also fills a year ANAF returned empty. This needs an MFP row imported with its indicators. A lead that already ran `financials` picks this up on its next run.

### listafirme

A paid API. It needs `LISTAFIRME_API_KEY`, set on Convex for the Convex scripts and in `.env` for the others.

| Call | Used for | Cached |
|---|---|---|
| `info-v3` | Details for one CUI | 7 days; a field already paid for isn't bought twice |

Administrators and Website are the only fields the app buys. Everything else listafirme sells is free from ANAF or MFP.

Administrators become contacts, keeping only active ones. Website becomes the lead's domain.

Nothing buys automatically: a person starts each purchase. `discover-mfp` and `cuis` have a checkbox that's off by default and a credit cap, and `cuis` only buys for companies it hasn't seen before.

## Which script uses what

| Script | Companies come from | Then |
|---|---|---|
| `discover-mfp` | MFP, by CAEN and size | ANAF, then optionally listafirme contacts |
| `cuis` | A pasted CUI list | ANAF and MFP, then optionally listafirme contacts for new companies |
| `listafirme-contacts` | An existing lead | Administrators and website |
| `financials` | An existing lead | Copies the MFP year, then ANAF `bilant` for the rest |

Any CUI ANAF doesn't know is dropped before credits are spent. `discover-mfp` skips companies already prospected, so repeat runs find new ones. `cuis` updates them instead, which is what "Refresh ANAF record" on the lead page runs.

## What ends up on the lead

| Lead field | Comes from |
|---|---|
| `name` | ANAF |
| `national_ids.cui` | MFP, or a pasted list. ANAF confirms it |
| `sub_jurisdiction` (county) | ANAF |
| `city` | ANAF |
| `legal_suffix` | Parsed from the ANAF name |
| `caen` | ANAF; MFP fills it if empty |
| `domain` | listafirme; `discover-contacts` can also find it |
| `employees_estimate`, `revenue_ron`, `profit_ron` | MFP at creation, then see below |
| `industry` | Nothing: all of these sources leave it empty. Scoring reads the CAEN division instead |
| `lead_source` | Set on creation: `mfp` from `discover-mfp`, `anaf_direct` from `cuis` (pipeline-50-plan.md #8) |

The address, VAT status and inactive flag stay in `companiesSeed` and are used for filtering. They aren't on the lead. ANAF's phone is on the lead as `company_phone`, and shows as an "ANAF contact" that's never drafted to.

The website comes from listafirme or a person. Search doesn't look for it any more, and "Find department contacts" says to fetch the website first when there isn't one.

A lead is matched to an existing one by CUI first, then by domain.

### Which figure wins

- **When a lead is created:** the MFP figures.
- **When a lead is updated:** an empty value from a source never erases what's on the lead. `cuis` then re-derives the figures, as below.
- **After `financials` runs:** the newest filed year on the standard template, from ANAF or copied from MFP, then the MFP row. Older leads can also fall back to listafirme figures bought before this was removed.

An employee count above 100,000 is treated as a parsing error and dropped.

### Which website wins

A website already on the lead is kept, and an incoming empty value can't erase it. A person's choice outranks any source, including their removing one.

## Things to watch

- **Cold email has a legal question open.** Sources on Law 506/2004 art. 12 say prior consent is needed for commercial email, including to companies. Get a Romanian lawyer's view before sending to real prospects. **Until there's an answer (pipeline-50-plan.md, #30), production stays locked to test mode:** `npx convex env set SEND_MODE_LOCK test --prod`. Record the lawyer's answer here, with the date, before removing the lock.
- **Guessed emails are unchecked.** Discovery and `enrich` never call Hunter. The outreach contact is checked when a lead moves to email outreach, and a live send refuses a guess that wasn't cleared.
- **Brave finds far fewer people.** On 5 LinkedIn searches it found 4 against Serper's 24.

1. **"Exclude VAT cancelled"** (fixed 2026-11-10, pipeline-50-plan.md #5) now drops only a company whose registration ended or was cancelled. A company that was never VAT-registered is `not_registered` and stays. Rows imported earlier say `suspended` for both cases; the filter reads the stored raw ANAF answer instead when it has one.
2. **`dissolved` means inactive.** It holds ANAF's inactive flag, which isn't the same as legally dissolved. A company can be inactive for tax purposes and still exist.
3. **The legal form** (fixed 2026-11-10, #6) comes from ANAF's own `forma_juridica` first, then from the name. When neither says, it's left empty instead of SRL. Leads imported earlier keep their old value until "Refresh ANAF record" runs.
4. **`revenue_eur` is a rough figure.** It's RON ÷ 5, used only for filtering against preset thresholds, and it's never stored on the lead.
5. **MFP figures can be a year or more old.** They describe the fiscal year of the imported file, so check the year on the Sources tab.
6. **Discovery can keep a lead with no contacts.** Without listafirme, ANAF only gives a placeholder administrator, which is dropped, so `discover-mfp` keeps the lead with no contacts.
7. **"termene" is a leftover name.** `termene:cui:…`, `TermeneCompany` and similar describe the data shape. termene.ro isn't a source.
