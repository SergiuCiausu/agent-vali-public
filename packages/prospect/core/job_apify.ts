/**
 * Job ads from Apify actors (job-postings-plan.md §1 D and E, phase 3). Off by
 * default: they cost money, and the LinkedIn one is grey under LinkedIn's terms.
 * Pure: the Convex action calls the actors.
 *
 * Actors differ and change, so each one is set in env with its input as JSON,
 * where "{company}" (in any string value) becomes the company's search name:
 *   APIFY_JOBS_ACTOR      + APIFY_JOBS_INPUT        e.g. an eJobs / BestJobs actor
 *   APIFY_LINKEDIN_JOBS_ACTOR + APIFY_LINKEDIN_JOBS_INPUT   a no-cookie LinkedIn Jobs actor
 * The reader accepts the common field names and drops what it can't read.
 * No actor has been run yet (no APIFY_API_TOKEN on dev): check the reader
 * against one real run of the chosen actor.
 */
import { DESCRIPTION_MAX, htmlToPlain, isoDay, parseSalaryText, type LdJob } from "./job_postings";

export type ApifyJobSource = "jobs" | "linkedin_jobs";

export const APIFY_JOB_ENV: Record<ApifyJobSource, { actor: string; input: string; label: string }> = {
  jobs: { actor: "APIFY_JOBS_ACTOR", input: "APIFY_JOBS_INPUT", label: "Apify (site-uri de anunțuri)" },
  linkedin_jobs: { actor: "APIFY_LINKEDIN_JOBS_ACTOR", input: "APIFY_LINKEDIN_JOBS_INPUT", label: "Apify (LinkedIn Jobs)" },
};

/** Items read per actor run, and the most one run may charge. */
export const APIFY_JOB_LIMIT = 30;
export const APIFY_JOB_MAX_CHARGE_USD = 0.05;

/** Puts the company name into every string value, so a name can't change the JSON's shape. */
export function fillCompany(value: unknown, company: string): unknown {
  if (typeof value === "string") return value.replaceAll("{company}", company);
  if (Array.isArray(value)) return value.map((v) => fillCompany(v, company));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fillCompany(v, company)]));
  }
  return value;
}

const str = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
const rec = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const first = (o: Record<string, unknown>, keys: string[]): string | null => {
  for (const k of keys) {
    const v = o[k];
    const s = str(v) ?? str(rec(v).name) ?? (Array.isArray(v) ? str(v[0]) ?? str(rec(v[0]).name) : null);
    if (s) return s;
  }
  return null;
};

function dateOf(o: Record<string, unknown>): string | null {
  for (const k of ["datePosted", "postedAt", "publishedAt", "postedDate", "date", "listedAt", "createdAt"]) {
    const v = o[k];
    if (typeof v === "number" && Number.isFinite(v)) return new Date(v > 1e12 ? v : v * 1000).toISOString().slice(0, 10);
    const d = isoDay(str(v));
    if (d) return d;
  }
  return null;
}

/** "Cluj-Napoca, Cluj, Romania" → "Cluj-Napoca". */
function cityOf(o: Record<string, unknown>): string | null {
  const s = first(o, ["city", "location", "jobLocation", "locations", "place"]);
  if (!s) return null;
  const c = s.split(/[,;|]/)[0]!.trim();
  return c && !/^(romania|românia|remote)$/i.test(c) ? c : null;
}

/** Only https URLs on a site, never javascript: or the like. */
function urlOf(o: Record<string, unknown>): string | null {
  const u = first(o, ["url", "jobUrl", "link", "applyUrl", "jobLink", "detailUrl"]);
  return u && /^https:\/\/[^\s]+$/i.test(u) ? u : null;
}

export interface ApifyAd {
  url: string;
  externalId: string | null;
  ad: LdJob;
}

/** The ads in an actor's dataset. Items without a title or an https URL are dropped. At most APIFY_JOB_LIMIT. */
export function normalizeApifyJobs(items: unknown): ApifyAd[] {
  if (!Array.isArray(items)) return [];
  const out: ApifyAd[] = [];
  for (const raw of items) {
    if (out.length >= APIFY_JOB_LIMIT) break;
    const o = rec(raw);
    const title = first(o, ["title", "jobTitle", "positionName", "position", "name"]);
    const url = urlOf(o);
    if (!title || !url) continue;
    const salary = parseSalaryText(first(o, ["salary", "salaryText", "salaryRange"]));
    const description = htmlToPlain(first(o, ["description", "descriptionText", "descriptionHtml", "jobDescription"]) ?? "").slice(0, DESCRIPTION_MAX);
    out.push({
      url,
      externalId: first(o, ["id", "jobId", "externalId"]),
      ad: {
        title: htmlToPlain(title).slice(0, 200),
        employerName: first(o, ["companyName", "company", "employer", "employerName", "hiringOrganization", "organization"]),
        city: cityOf(o),
        postedAt: dateOf(o),
        expiresAt: isoDay(first(o, ["validThrough", "expiresAt", "expirationDate"])),
        salaryMin: salary?.min ?? null,
        salaryMax: salary?.max ?? null,
        currency: salary?.currency ?? null,
        contractType: first(o, ["contractType", "employmentType", "jobType"]),
        description,
      },
    });
  }
  return out;
}
