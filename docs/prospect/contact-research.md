# Contact research pipeline

`contact-research` collects what one contact person has made public, keeps only what is really about them, and has Claude write a short profile. Every item in the profile quotes a source that was read and checked.

**Status (2026-11-09):** built and covered by unit tests, but not deployed and never run on real data. Costs, source coverage and the Apify output format are unconfirmed until the first live runs.

The legal assessment is in [contact-research-lia.md](contact-research-lia.md). Cost detail is in [costs.md](costs.md), section 2a.

## How to run it

| Where | What it does |
|---|---|
| Contact page, Research tab | Runs one contact. You choose the search depth, and can turn on full LinkedIn posts. |
| Lead's Contacts tab, or the Contacts list | Tick up to 5 contacts, then "Research selected". You choose the depth and confirm the total searches. Each contact becomes its own run, so one failure doesn't affect the others. |

- A person always starts a run. There is no schedule and no bulk run beyond 5.
- The limit of 5 exists only in the screen. The API accepts one contact per request and doesn't count batches.
- Company-line contacts and role inboxes have no checkbox. A contact needs at least a two-part name.
- Full LinkedIn posts are only available on the single-contact path.

**Search depth:** both depths cover all 30 sources. Standard uses up to 10 searches and combines more sites into each one, so a busy search can hide smaller sites. Deep uses up to 18. A search with nothing to target, such as one for the company site when the lead has no domain, isn't spent.

## What happens in a run

1. **Load.** Stops if the contact is missing, blocked for research, not linked to the lead, or has no usable name. Also stops if the Anthropic or search key is missing.
2. **Search.** Builds the queries for the chosen depth and runs them through the same free search pool as discovery. Results are cached for 30 days.
3. **Select.** Removes duplicates, directory sites and excluded sites. Keeps up to 12 articles at Standard or 16 at Deep, at most 3 per search, plus 3 videos and 8 LinkedIn results.
4. **Fetch.** Reads at most 5 pages at a time. Company pages already saved for the company summary are reused. A page that can't be read falls back to its search snippet. Videos use Supadata captions when a key is set.
5. **LinkedIn (optional).** Fetches full posts through Apify, only if ticked and the contact has a profile URL.
6. **Identify.** Decides whether each document is about this person, as described below. Documents that fail are dropped.
7. **Trim.** Articles keep up to 6,000 characters around the name. Result lists keep only the lines holding the name, up to 800 characters, with birth years removed.
8. **Summarise.** Sonnet 5.5 writes the profile from at most 60,000 characters of source text, treated as untrusted input. If nothing was tied to the person, no model call is made.
9. **Verify.** Code checks each item, as described below, and drops any that fail.
10. **Save.** Evidence and profile are saved in one transaction. If the contact was blocked while the run was going, everything is erased instead.

## Identity check

| Result | When | What happens |
|---|---|---|
| Confirmed | The post comes from the contact's own LinkedIn profile, or the name and company are both present | Kept |
| Probable | The name is present with their title, city or industry, but not the company | Haiku decides, on at most 8 documents per run. If kept, it shows a "May be a namesake" label |
| Rejected | The name is absent, nothing ties it to the contact, or the post is from a different profile | Dropped |

If the Haiku check is unavailable, probable documents are dropped. Matching ignores case, diacritics and name order.

## The profile

| Block | Content |
|---|---|
| In short | A brief overview. It has no quotes, so sentences with a banned topic or a number not found in the sources are removed |
| Career | Professional history |
| Current focus | What they are working on now |
| Public statements | What they have said publicly |
| Priorities | Stated work priorities |
| Rapport | At most 3 public interests or activities |

An item is kept only if all of these hold:
- It has a quote long enough to check, and that quote appears in a source that was read.
- The quote doesn't look like an instruction to the model.
- Neither the item nor its quote touches a banned topic: health, religion, politics, union membership, ethnicity, sexuality, family, home address, personal finances, age or birth date, legal or criminal matters.

**Rapport** has a stricter rule. Its quote must come from one of these:
- the contact's own proven LinkedIn post
- a self-published source where the name appears as author, in the title, the first 300 characters or the author tag
- an NGO, race or club listing that passed the identity check

Press and other third-party pages can't support a Rapport item.

## The 30 sources

"Own" means the person may have written it. "About" means someone else wrote it. "Activity" means a listing of what they took part in. Snippet sources are read only from what the search engine shows, because those sites sit behind a login or refuse plain fetches.

| # | Source | Read | Type | Search at 10 | Search at 18 |
|---|---|---|---|---|---|
| 1 | Company team bios | Page | Own | 3 | 4 |
| 2 | Company blog or newsletter | Page | Own | 3 | 4 |
| 3 | Personal site or blog | Page | Own | 4 | 5 |
| 4 | Medium | Page | Own | 4 | 5 |
| 5 | Substack | Page | Own | 4 | 5 |
| 6 | LinkedIn articles | Snippet | Own | 2 | 3 |
| 7 | Goodreads | Snippet | Own | 4 | 6 |
| 8 | Amazon author pages | Snippet | Own | 4 | 6 |
| 9 | Flickr, Behance | Page | Own | 4 | 6 |
| 10 | Ziarul Financiar | Page | About | 5 | 7 |
| 11 | Profit.ro | Page | About | 5 | 7 |
| 12 | Wall-Street.ro | Page | About | 5 | 7 |
| 13 | Forbes România | Page | About | 5 | 8 |
| 14 | Business Review | Page | About | 5 | 8 |
| 15 | Capital | Page | About | 5 | 8 |
| 16 | Trade magazines | Page | About | 6 | 9 |
| 17 | County newspapers | Page | About | 6 | 10 |
| 18 | Conference pages | Page | About | 7 | 11 |
| 19 | Eventbrite, Meetup | Page | About | 7 | 11 |
| 20 | Podcast notes | Snippet | About | 8 | 13 |
| 21 | Guest lectures, advisory boards | Page | About | 8 | 14 |
| 22 | Webinar pages | Page | About | 7 | 12 |
| 23 | Chambers of commerce | Page | About | 9 | 15 |
| 24 | AmCham, bilateral chambers | Page | About | 9 | 15 |
| 25 | Sector associations | Page | About | 9 | 16 |
| 26 | Business awards | Page | About | 9 | 16 |
| 27 | Scholar, ResearchGate, patents | Snippet | About | 10 | 17 |
| 28 | University alumni | Page | About | 10 | 14 |
| 29 | NGO boards, volunteer pages | Page | Activity | 10 | 18 |
| 30 | Race results, club pages | Page | Activity | 10 | 18 |

Search 1 at both depths is the name plus the company. Search 2 at Depth 10 combines YouTube and LinkedIn. At Depth 18, search 2 is YouTube and search 3 is LinkedIn.

A result is matched to a source by its site first, then by the words on it among the sources its search covers, then by that search's general source. A result that matches nothing is treated as written by someone else.

**Never used:** logging in or getting around a block, personal Facebook and Instagram, Strava, Reddit, pseudonymous accounts.

## Personal data handling

| What | How long |
|---|---|
| Source text | Deleted after 30 days by a daily job |
| Search cache rows holding the name | Deleted after 30 days |
| Profile with its quotes and links | Kept until "Delete research and block" is used |
| Run logs | Hold site names and reasons only, never names or text |

- **Delete research and block** removes the evidence, profiles and cached searches for good, and stops future runs. Use it for an objection or erasure request. Undoing a mistaken block is only possible from the command line: `npx convex run contactEvidence:unblockInternal '{"contactId":"..."}'`.
- **Notice date.** The Research tab shows "GDPR notice due by", 30 days after the first run that found something. A refresh doesn't move it.

## Setup

| Setting (Convex env) | Needed for | Required |
|---|---|---|
| `ANTHROPIC_API_KEY` | Identity check and profile | Yes |
| `SERPER_API_KEY`, `BRAVE_SEARCH_API_KEY` | Search | At least one |
| `SUPADATA_API_KEY` | Video captions. Without it, videos fall back to snippets | No |
| `APIFY_API_TOKEN`, `APIFY_LINKEDIN_POSTS_ACTOR`, `APIFY_LINKEDIN_POSTS_INPUT` | Full LinkedIn posts, capped at $0.10 per run | No |
| `CONTACT_RESEARCH_MODEL` | Replaces the default Sonnet 5.5 | No |

Trade magazines and associations are listed by 2-digit CAEN division under `research_sector_sites` in `config/contact_sources.json`. Only food (10, 11) and construction (41–43) have sites so far, and other sectors fall back to keyword searches. After changing that file, run `tsx src/scripts/seed_convex.ts --only config`.

## Cost per contact

These are estimates until measured on live runs.

| Depth | Searches | Claude |
|---|---|---|
| Standard | Up to 10, from the free pool | About $0.06 |
| Deep | Up to 18, from the free pool | About $0.08 |

If nothing else used it, Serper's 2,500 free searches would last about 250 contacts at Standard or 140 at Deep. Cached searches don't use the pool.

## When a run stops or comes back thin

| Situation | Result |
|---|---|
| No search service could answer and there are no results | Error, nothing saved |
| Search ran out partway | Saved, and marked as possibly incomplete |
| Claude refused, was rate-limited or returned bad JSON | Error, nothing saved |
| Nothing could be tied to the person | Saved as "Nothing public could be tied to this person" |
| Supadata or Apify unavailable | Saved, with the skipped part named in the run summary |

## Known limits

- **Namesakes on listings.** NGO pages and race results are weak proof of identity. A common name on a race held in the contact's city can reach Haiku and be accepted, so check these by hand first.
- **Opt-out and Art. 14.** Docs say every message carries an opt-out, but no such text was found in the code, and the notice itself isn't built. Both are needed before using this at volume.
- **Thin sources.** Scholar is poorly indexed, and snippet sources give only a line or two.
- **Transcripts.** Captions don't identify speakers, so transcript items are flagged as speaker unknown.

## Where the code is

| Part | File |
|---|---|
| The 30 sources, queries and matching | `src/core/research_sources.ts` |
| Identity check, selection and trimming | `src/core/contact_identity.ts` |
| Prompts, banned topics and verification | `src/core/contact_research.ts` |
| The run itself | `convex/actions_contactResearch.ts` |
| Saving, deleting and expiry | `convex/contactEvidence.ts` |
| Video captions | `convex/cs_transcripts.ts` |
| LinkedIn posts | `convex/cs_linkedinPosts.ts` |
| Profile card | `ui/components/contacts/contact-research-card.tsx` |
| Checkboxes and batch start | `ui/components/contacts/research-selection.tsx` |
