/**
 * SEAP / SICAP public procurement (seap-equipment-plan.md, phase 1): the pure
 * half of the `seap` script. Turns e-licitatie.ro's public JSON API answers
 * into records for one lead. Fetching lives in convex/actions_seap.ts.
 *
 * Endpoints (checked live 2026-11-19, fixtures in __fixtures__/seap/):
 *   - ComboPub/searchSuppliers | searchContractingAuthorities?filter=<cui>
 *       CUI → SEAP's internal entity id. `text` is "<CUI> <NAME>", with the CUI
 *       written "414118", "RO 414118", "RO1234506" or even "R24680133".
 *   - DirectAcquisitionCommon/GetDirectAcquisitionList/ (POST, supplierId or contractingAuthorityId)
 *   - PublicDirectAcquisition/getView/{id}: the item lines. Needs a Referer header.
 *   - NoticeCommon/GetCANoticeList/ (POST, contractingAuthorityId): award notices of a buyer.
 *   - C_PUBLIC_CANotice/GetCANoticeContracts (POST): the contracts and winners of one notice.
 *     A minimal body is refused ("Value cannot be null"), so the full filter is sent.
 *
 * A factory is almost always a SUPPLIER here (it sells to public bodies): that
 * shows what it makes, not what it owns. As a BUYER (state-owned plants) its
 * records are machines and spare parts it bought. `role` keeps the two apart.
 *
 * All text is third-party and untrusted: capped here, shown as plain text.
 * Personal fields (the item's `assignedUserEmail`, contact points) are never copied.
 */
import { cuiDigits } from "./job_postings";
import { roNumber } from "./ro_format";

export { cuiDigits };

export const SEAP_API = "https://www.e-licitatie.ro/api-pub";
export const SEAP_REFERER = "https://www.e-licitatie.ro/pub";
/** One page holds every record of all but the largest suppliers (773 rows took about 1 s). */
export const SEAP_PAGE_SIZE = 2000;
/** A guard against a runaway loop; 10 pages = 20,000 records. */
export const SEAP_MAX_PAGES = 10;
export const DEFAULT_MAX_VIEWS = 60;
export const MAX_VIEWS = 200;
/** Award notices of a buyer whose contracts (winners) are read. */
export const MAX_NOTICE_CONTRACTS = 40;

const TITLE_CHARS = 300;
const DESCRIPTION_CHARS = 1500;
const ITEM_NAME_CHARS = 200;
const ITEM_DESCRIPTION_CHARS = 600;
const MAX_ITEMS = 30;

export type SeapRole = "supplier" | "authority";
export type SeapKind = "direct" | "award";

export interface SeapItem {
  name: string;
  description: string | null;
  quantity: number | null;
  unit: string | null;
  unitPrice: number | null;
  cpvCode: string | null;
}

export interface SeapRecord {
  key: string;
  role: SeapRole;
  kind: SeapKind;
  title: string;
  description: string | null;
  cpvCode: string | null;
  cpvName: string | null;
  valueRon: number | null;
  publishedAt: string | null;
  finalizedAt: string | null;
  counterpartyName: string | null;
  counterpartyCui: string | null;
  items: SeapItem[];
  externalId: string;
  url: string;
}

// -----------------------------------------------------------------------------
// Small helpers
// -----------------------------------------------------------------------------

const str = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.replace(/\s+/g, " ").trim() : null);
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const cap = (s: string | null, n: number): string | null => (s == null ? null : s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** "2025-03-07T12:30:52+02:00" stays as SEAP wrote it (with its offset); junk becomes null. */
function isoOrNull(x: unknown): string | null {
  const s = str(x);
  return s && !Number.isNaN(Date.parse(s)) ? s : null;
}

/**
 * "RO 414118 ELECTROMAGNETICA" → { cui: "414118", name: "ELECTROMAGNETICA" }.
 * SEAP prefixes the CUI with "RO", "RO ", or a lone letter ("R24680133"), and
 * award notices write "RO 1234506 - AEROTEH S.A.".
 */
export function splitCuiName(text: string | null | undefined): { cui: string | null; name: string | null } {
  const s = str(text);
  if (!s) return { cui: null, name: null };
  const m = /^(?:[A-Za-z]{1,2}\s*)?(\d{2,10})\s*(?:-\s*)?(.*)$/.exec(s);
  if (!m) return { cui: null, name: s };
  return { cui: cuiDigits(m[1]), name: str(m[2]) };
}

/** "09134200-9 - Motorina (Rev.2)" → { code: "09134200", name: "Motorina" }. */
export function parseCpv(text: string | null | undefined): { code: string | null; name: string | null } {
  const s = str(text);
  if (!s) return { code: null, name: null };
  const m = /^(\d{8})(?:-\d)?\s*(?:-\s*(.*))?$/.exec(s);
  if (!m) return { code: null, name: cleanCpvName(s) };
  return { code: m[1]!, name: cleanCpvName(m[2] ?? null) };
}

function cleanCpvName(s: string | null): string | null {
  return str((s ?? "").replace(/\s*\(Rev\.\s*\d+\)\s*$/i, ""));
}

// -----------------------------------------------------------------------------
// Entity lookup
// -----------------------------------------------------------------------------

export interface ComboRow { id?: unknown; text?: unknown }

/**
 * The entity whose CUI is exactly the lead's. A name search returns look-alikes
 * ("ELECTROMAGNETICA GOLDSTAR"), and even a CUI search is a text match, so the
 * CUI written in `text` must be the same number.
 */
export function pickEntity(cui: string, rows: ComboRow[] | null | undefined): { id: number; name: string | null } | null {
  const want = cuiDigits(cui);
  if (!want) return null;
  for (const r of rows ?? []) {
    const id = num(r.id);
    if (id == null) continue;
    const parsed = splitCuiName(typeof r.text === "string" ? r.text : null);
    if (parsed.cui === want) return { id, name: parsed.name };
  }
  return null;
}

// -----------------------------------------------------------------------------
// Direct acquisitions
// -----------------------------------------------------------------------------

export interface DirectListRow {
  directAcquisitionId?: unknown;
  directAcquisitionName?: unknown;
  uniqueIdentificationCode?: unknown;
  cpvCode?: unknown;
  publicationDate?: unknown;
  finalizationDate?: unknown;
  supplier?: unknown;
  contractingAuthority?: unknown;
  closingValue?: unknown;
  estimatedValueRon?: unknown;
  sysDirectAcquisitionState?: { id?: unknown; text?: unknown } | null;
}

export const directUrl = (id: string | number) => `https://www.e-licitatie.ro/pub/direct-acquisition/view/${id}`;
export const noticeUrl = (id: string | number) => `https://www.e-licitatie.ro/pub/notices/ca-notices/view-c/${id}`;

/** State 7 ("Oferta acceptata") is a purchase that happened; others (rejected, cancelled) are left out. */
export const DIRECT_ACCEPTED_STATE = 7;

export function isAcceptedDirect(row: DirectListRow): boolean {
  const id = num(row.sysDirectAcquisitionState?.id);
  return id == null || id === DIRECT_ACCEPTED_STATE;
}

/** One list row. `role` is the lead's side: as supplier the other party is the authority, and the reverse. */
export function fromDirectList(row: DirectListRow, role: SeapRole): SeapRecord | null {
  const id = num(row.directAcquisitionId);
  const title = str(row.directAcquisitionName);
  if (id == null || !title) return null;
  const cpv = parseCpv(typeof row.cpvCode === "string" ? row.cpvCode : null);
  const other = splitCuiName(typeof (role === "supplier" ? row.contractingAuthority : row.supplier) === "string"
    ? (role === "supplier" ? row.contractingAuthority : row.supplier) as string
    : null);
  return {
    key: `direct:${id}`,
    role,
    kind: "direct",
    title: cap(title, TITLE_CHARS)!,
    description: null,
    cpvCode: cpv.code,
    cpvName: cpv.name,
    valueRon: num(row.closingValue) ?? num(row.estimatedValueRon),
    publishedAt: isoOrNull(row.publicationDate),
    finalizedAt: isoOrNull(row.finalizationDate),
    counterpartyName: cap(other.name, 200),
    counterpartyCui: other.cui,
    items: [],
    externalId: str(row.uniqueIdentificationCode) ?? String(id),
    url: directUrl(id),
  };
}

export interface DirectView {
  directAcquisitionDescription?: unknown;
  directAcquisitionItems?: Array<{
    catalogItemName?: unknown;
    catalogItemDescription?: unknown;
    itemQuantity?: unknown;
    itemMeasureUnit?: unknown;
    itemClosingPrice?: unknown;
    cpvCode?: { localeKey?: unknown } | null;
  }> | null;
}

/** The item lines and description from getView, onto the list record. Copies only whitelisted fields. */
export function withView(rec: SeapRecord, view: DirectView | null | undefined): SeapRecord {
  if (!view) return rec;
  const items: SeapItem[] = (view.directAcquisitionItems ?? []).slice(0, MAX_ITEMS).flatMap((it) => {
    const name = str(it.catalogItemName);
    if (!name) return [];
    const description = str(it.catalogItemDescription);
    return [{
      name: cap(name, ITEM_NAME_CHARS)!,
      // Often the name again: keep it only when it says more.
      description: description && description.toLowerCase() !== name.toLowerCase() ? cap(description, ITEM_DESCRIPTION_CHARS) : null,
      quantity: num(it.itemQuantity),
      unit: str(it.itemMeasureUnit),
      unitPrice: num(it.itemClosingPrice),
      cpvCode: parseCpv(typeof it.cpvCode?.localeKey === "string" ? it.cpvCode.localeKey : null).code,
    }];
  });
  const description = str(view.directAcquisitionDescription);
  return {
    ...rec,
    description: description && description.toLowerCase() !== rec.title.toLowerCase() ? cap(description, DESCRIPTION_CHARS) : rec.description,
    items: items.length ? items : rec.items,
  };
}

/**
 * Which records to open for item lines: one per distinct title first (the same
 * product sold to 50 town halls needs reading once), newest first, then the
 * rest by date until `max`. Records that already have items are skipped.
 */
export function pickViewsToFetch(records: SeapRecord[], max: number): SeapRecord[] {
  if (max <= 0) return [];
  const direct = records
    .filter((r) => r.kind === "direct" && !r.items.length)
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  const picked: SeapRecord[] = [];
  const titles = new Set<string>();
  for (const r of direct) {
    const t = r.title.toLowerCase();
    if (titles.has(t)) continue;
    titles.add(t);
    picked.push(r);
    if (picked.length >= max) return picked;
  }
  for (const r of direct) {
    if (picked.length >= max) break;
    if (!picked.includes(r)) picked.push(r);
  }
  return picked;
}

// -----------------------------------------------------------------------------
// Award notices (as buyer)
// -----------------------------------------------------------------------------

export interface NoticeListRow {
  caNoticeId?: unknown;
  noticeNo?: unknown;
  contractTitle?: unknown;
  cpvCodeAndName?: unknown;
  ronContractValue?: unknown;
  noticeStateDate?: unknown;
  sysProcedureType?: { text?: unknown } | null;
  sysAcquisitionContractType?: { text?: unknown } | null;
}

export interface NoticeContractRow {
  contractNo?: unknown;
  contractDate?: unknown;
  contractTitle?: unknown;
  winner?: { name?: unknown; fiscalNumber?: unknown } | null;
  winners?: Array<{ name?: unknown; fiscalNumber?: unknown }> | null;
}

/** The body GetCANoticeContracts accepts. Leaving the filters out fails with "Value cannot be null". */
export function noticeContractsBody(caNoticeId: number): Record<string, unknown> {
  const range = { from: null, to: null };
  return {
    caNoticeId, contractNo: null, winnerTitle: null, winnerFiscalNumber: null,
    contractDate: range, contractValue: range, contractMinOffer: range, contractMaxOffer: range,
    contractAssigmentTypeId: null, lots: null, sortOrder: [], sysContractFrameworkType: {}, skip: 0, take: 50,
  };
}

/**
 * One award notice of the lead as buyer. Its winners come from the contracts
 * call when it was read; a notice with several winners names them all.
 * A value of 0 means SEAP hides it (framework agreements), so it's null here.
 */
export function fromNotice(row: NoticeListRow, contracts: NoticeContractRow[] | null): SeapRecord | null {
  const id = num(row.caNoticeId);
  const title = str(row.contractTitle);
  if (id == null || !title) return null;
  const cpv = parseCpv(typeof row.cpvCodeAndName === "string" ? row.cpvCodeAndName : null);
  const winners = new Map<string, { name: string | null; cui: string | null }>();
  for (const c of contracts ?? []) {
    for (const w of [...(c.winners ?? []), ...(c.winner ? [c.winner] : [])]) {
      const cui = cuiDigits(typeof w.fiscalNumber === "string" ? w.fiscalNumber : null);
      const name = str(w.name);
      const key = cui ?? name ?? "";
      if (key && !winners.has(key)) winners.set(key, { name, cui });
    }
  }
  const list = [...winners.values()];
  const procedure = [str(row.sysAcquisitionContractType?.text), str(row.sysProcedureType?.text)].filter(Boolean).join(", ");
  const value = num(row.ronContractValue);
  return {
    key: `award:${id}`,
    role: "authority",
    kind: "award",
    title: cap(title, TITLE_CHARS)!,
    description: procedure || null,
    cpvCode: cpv.code,
    cpvName: cpv.name,
    valueRon: value && value > 0 ? value : null,
    publishedAt: isoOrNull(row.noticeStateDate),
    finalizedAt: isoOrNull((contracts ?? []).map((c) => c.contractDate).find((d) => typeof d === "string")),
    counterpartyName: cap(list.map((w) => w.name).filter(Boolean).join(", ") || null, 200),
    counterpartyCui: list.length === 1 ? list[0]!.cui : null,
    items: [],
    externalId: str(row.noticeNo) ?? String(id),
    url: noticeUrl(id),
  };
}

// -----------------------------------------------------------------------------
// Summary and digest
// -----------------------------------------------------------------------------

export interface SeapSummary {
  supplierCount: number;
  authorityCount: number;
  totalValueRon: number;
  topCpv: Array<{ code: string; name: string | null; count: number }>;
  firstRecordAt: string | null;
  lastRecordAt: string | null;
}

/** CPV classes are compared on their first 5 digits ("31520" = lamps), which groups close products together. */
export const cpvClass = (code: string | null) => (code ? code.slice(0, 5) : null);

export function summarize(records: Pick<SeapRecord, "role" | "cpvCode" | "cpvName" | "valueRon" | "publishedAt">[], top = 5): SeapSummary {
  const byClass = new Map<string, { code: string; name: string | null; count: number }>();
  let total = 0;
  let first: string | null = null;
  let last: string | null = null;
  for (const r of records) {
    total += r.valueRon ?? 0;
    if (r.publishedAt) {
      if (!first || r.publishedAt < first) first = r.publishedAt;
      if (!last || r.publishedAt > last) last = r.publishedAt;
    }
    const c = cpvClass(r.cpvCode);
    if (!c) continue;
    const row = byClass.get(c) ?? { code: r.cpvCode!, name: r.cpvName, count: 0 };
    row.count++;
    byClass.set(c, row);
  }
  return {
    supplierCount: records.filter((r) => r.role === "supplier").length,
    authorityCount: records.filter((r) => r.role === "authority").length,
    totalValueRon: Math.round(total),
    topCpv: [...byClass.values()].sort((a, b) => b.count - a.count || a.code.localeCompare(b.code)).slice(0, top),
    firstRecordAt: first,
    lastRecordAt: last,
  };
}

const DIGEST_CHARS = 6000;

/**
 * The text stored as companyEvidence (kind "seap") for the summary and the
 * equipment layer: what the company sells to public bodies and, when it buys
 * through SEAP, what it bought. Counts and the most frequent distinct titles,
 * not every record.
 */
export function seapDigest(company: string, records: SeapRecord[]): string {
  const part = (role: SeapRole, heading: string): string | null => {
    const rows = records.filter((r) => r.role === role);
    if (!rows.length) return null;
    const s = summarize(rows, 8);
    const titles = new Map<string, number>();
    for (const r of rows) {
      for (const t of [r.title, ...r.items.map((i) => i.name)]) {
        const k = t.trim();
        titles.set(k, (titles.get(k) ?? 0) + 1);
      }
    }
    const topTitles = [...titles.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
    const span = s.firstRecordAt && s.lastRecordAt ? ` (${s.firstRecordAt.slice(0, 4)}–${s.lastRecordAt.slice(0, 4)})` : "";
    return [
      `${heading}: ${rows.length} înregistrări${span}, valoare totală ${roNumber(s.totalValueRon)} lei.`,
      `Clase CPV: ${s.topCpv.map((c) => `${c.code} ${c.name ?? ""} ×${c.count}`.trim()).join("; ")}.`,
      `Produse și servicii: ${topTitles.map(([t, n]) => (n > 1 ? `${t} ×${n}` : t)).join("; ")}.`,
    ].join("\n");
  };
  const text = [
    `${company} în SEAP (achiziții publice).`,
    part("supplier", "Vinde către autorități publice"),
    part("authority", "Cumpără prin SEAP (ca autoritate contractantă)"),
  ].filter(Boolean).join("\n\n");
  return text.length > DIGEST_CHARS ? `${text.slice(0, DIGEST_CHARS - 1)}…` : text;
}
