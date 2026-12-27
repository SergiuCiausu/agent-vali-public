#!/usr/bin/env node
/**
 * One-time (per-year) ingest of the MFP bilanț open dataset into Convex.
 *
 * Pipeline:
 *   1. Download WEB_BL_BS_SL_AN<YEAR>.txt from data.gov.ro to cache/mfp/ (skipped if already present).
 *   2. Stream-parse (comma-delimited, no header, columns: CUI,CAEN,i1..i20).
 *   3. Pre-filter to CAEN section C (manufacturing, codes 10-33) + employees >= --min-employees.
 *   4. Batch-upsert to Convex `mfpCompanies` (chunks of 500, serial to avoid rate-limit).
 *
 * Re-runs are idempotent: Convex upsertBatch skips rows whose stored fiscalYear
 * is newer than the incoming one.
 */
import "dotenv/config";
import { promises as fs } from "node:fs";
import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import path from "node:path";
import { makeFunctionReference } from "convex/server";
import { getConvexClient } from "../../packages/prospect/core/convex";
import { ensureDir, fileExists } from "../../packages/prospect/core/io";
import { createRunLogger } from "../../packages/prospect/core/logger";
import { paths } from "../../packages/prospect/core/paths";

// Prospecting functions in convex/prospect, by name: importing the generated `api` would
// typecheck the whole backend with these scripts' stricter settings.
const mfp_upsertBatchRef = makeFunctionReference<"mutation">("prospect/mfp:upsertBatch");

interface Args {
  year: number;
  minEmployees: number;
  minRevenueRon: number;
  caenPrefixes: string[];
  forceRedownload: boolean;
  dryRun: boolean;
  maxRows: number | null;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  const read = (f: string) => { const i = argv.indexOf(f); return i >= 0 ? (argv[i + 1] ?? null) : null; };
  const yearStr = read("--year");
  const minEmp = read("--min-employees");
  const minRev = read("--min-revenue");
  const caen = read("--caen");
  const maxRows = read("--max-rows");
  const defaultPrefixes = Array.from({ length: 24 }, (_, i) => String(10 + i)); // "10".."33"
  return {
    year: yearStr ? Number(yearStr) : 2024,
    minEmployees: minEmp ? Number(minEmp) : 10,
    minRevenueRon: minRev ? Number(minRev) : 0,
    caenPrefixes: caen ? caen.split(",").map(s => s.trim()) : defaultPrefixes,
    forceRedownload: argv.includes("--force-redownload"),
    dryRun: argv.includes("--dry-run"),
    maxRows: maxRows ? Number(maxRows) : null,
  };
}

const DATASET_URL_BY_YEAR: Record<number, string> = {
  // Direct download URLs from data.gov.ro. Add entries for new years when they publish.
  2024: "https://data.gov.ro/dataset/d3caacb6-2c08-445e-94e6-8d36d00ab250/resource/f89140dc-20dd-494f-912a-d1a482188885/download/web_bl_bs_sl_an2024.txt",
};

async function download(url: string, outPath: string, log: Awaited<ReturnType<typeof createRunLogger>>): Promise<void> {
  console.log(`Downloading ${url}`);
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${url}`);
  if (!resp.body) throw new Error("no response body");
  await ensureDir(path.dirname(outPath));
  const total = Number(resp.headers.get("content-length") ?? "0");
  let received = 0;
  const out = createWriteStream(outPath);
  const reader = resp.body.getReader();
  let lastPct = -1;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out.write(Buffer.from(value));
    received += value.length;
    if (total > 0) {
      const pct = Math.floor((received / total) * 100);
      if (pct > lastPct && pct % 10 === 0) {
        console.log(`  ${pct}% (${(received / 1024 / 1024).toFixed(1)} MB)`);
        lastPct = pct;
      }
    }
  }
  await new Promise<void>((res, rej) => { out.end(); out.on("finish", res); out.on("error", rej); });
  await log.info("mfp_download_done", { url, outPath, bytes: received });
}

interface ParsedRow {
  cui: string;
  caen: string;
  employees: number;
  revenueRon: number;
  profitRon: number;
  /** I1..I20 in order (index 0 = I1). */
  indicators: number[];
}

/** Header of the data.gov.ro file. Indicator In lives at parts[n + 1]. */
const EXPECTED_HEADER = "CUI,CAEN,I1,I2,I3,I4,I5,I6,I7,I8,I9,I10,I11,I12,I13,I14,I15,I16,I17,I18,I19,I20";
const col = (n: number) => n + 1;   // I1 → parts[2] … I20 → parts[21]

/** Above this the row is a parsing error, not a company (largest RO employer ≈ 60k). */
const MAX_PLAUSIBLE_EMPLOYEES = 200_000;

function num(s: string | undefined): number {
  const n = Number((s ?? "").trim() || "0");
  return Number.isFinite(n) ? n : 0;
}

/**
 * Columns: CUI,CAEN,I1..I20 (comma-separated, blanks allowed). Relevant indicators:
 *   I13 Cifra de afaceri netă · I18 Profit net · I19 Pierdere netă · I20 Număr mediu de salariați
 * Returns "header" for the header line, null for malformed lines.
 */
function parseLine(line: string): ParsedRow | "header" | null {
  const parts = line.split(",");
  if (parts[0]?.trim().toUpperCase() === "CUI") return "header";
  if (parts.length < 22) return null;
  const cui = parts[0]?.trim();
  // CAEN is 4 digits; the file drops leading zeros (0111 → "111"), which would
  // otherwise match the "11" (beverages) prefix. Pad 3-digit codes back.
  const caenRaw = parts[1]?.trim();
  const caen = caenRaw && /^\d{3}$/.test(caenRaw) ? caenRaw.padStart(4, "0") : caenRaw;
  if (!cui || !/^\d{2,10}$/.test(cui)) return null;
  if (!caen || !/^\d{2,4}$/.test(caen)) return null;
  const revenueRon = num(parts[col(13)]);
  const profitRon = num(parts[col(18)]) - num(parts[col(19)]);   // net profit, negative when a loss was filed
  const employees = num(parts[col(20)]);
  const indicators = Array.from({ length: 20 }, (_, i) => num(parts[col(i + 1)]));
  return { cui, caen, employees, revenueRon, profitRon, indicators };
}

function matchesFilter(row: ParsedRow, args: Args): boolean {
  if (row.employees < args.minEmployees) return false;
  if (row.revenueRon < args.minRevenueRon) return false;
  if (!args.caenPrefixes.some(p => row.caen.startsWith(p))) return false;
  return true;
}

async function main(): Promise<void> {
  const log = createRunLogger();
  const args = parseArgs();
  await log.info("mfp_import_start", { ...args });

  const url = DATASET_URL_BY_YEAR[args.year];
  if (!url) {
    console.error(`No download URL known for year ${args.year}. Add it to DATASET_URL_BY_YEAR in import_mfp.ts.`);
    process.exit(1);
  }

  const rawPath = paths.mfpRawTxt(args.year);
  if (args.forceRedownload || !(await fileExists(rawPath))) {
    await download(url, rawPath, log);
  } else {
    const stat = await fs.stat(rawPath);
    console.log(`Using cached ${rawPath} (${(stat.size / 1024 / 1024).toFixed(1)} MB). --force-redownload to refresh.`);
  }

  console.log(`Parsing + filtering (CAEN prefixes: ${args.caenPrefixes.join(",")}; employees >= ${args.minEmployees}; revenue >= ${args.minRevenueRon} RON)…`);

  const client = args.dryRun ? null : getConvexClient();
  const rl = createInterface({ input: createReadStream(rawPath, { encoding: "utf8" }), crlfDelay: Infinity });

  let scanned = 0, matched = 0, uploaded = 0, batches = 0, skippedMalformed = 0, implausible = 0;
  let headerSeen = false;
  const samples: ParsedRow[] = [];
  let batch: ParsedRow[] = [];
  const BATCH_SIZE = 500;
  const flush = async () => {
    if (batch.length === 0) return;
    if (!client) { uploaded += batch.length; batch = []; batches++; return; }
    const rows = batch.map(b => ({ ...b, fiscalYear: args.year }));
    const res = await client.mutation(mfp_upsertBatchRef, { rows });
    uploaded += res.inserted + res.updated;
    batches++;
    batch = [];
  };

  for await (const line of rl) {
    scanned++;
    const row = parseLine(line);
    if (row === "header") {
      const got = line.trim().replace(/\s+/g, "").toUpperCase();
      if (got !== EXPECTED_HEADER) {
        throw new Error(`Unexpected MFP header — the column layout changed, check parseLine().
  expected: ${EXPECTED_HEADER}
  got:      ${got}`);
      }
      headerSeen = true;
      continue;
    }
    if (!row) { skippedMalformed++; continue; }
    if (row.employees > MAX_PLAUSIBLE_EMPLOYEES || row.employees < 0) {
      implausible++;
      if (scanned > 10_000 && implausible / scanned > 0.01) {
        throw new Error(`>1% of rows have implausible employee counts (${implausible}/${scanned}) — column mapping is wrong, aborting.`);
      }
      continue;
    }
    if (!matchesFilter(row, args)) continue;
    matched++;
    if (samples.length < 5) samples.push(row);
    batch.push(row);
    if (batch.length >= BATCH_SIZE) {
      await flush();
      if (batches % 10 === 0) console.log(`  scanned=${scanned}  matched=${matched}  uploaded=${uploaded}  batches=${batches}`);
    }
    if (args.maxRows && matched >= args.maxRows) break;
  }
  await flush();
  if (!headerSeen) console.warn("WARNING: no header line found — verify the column layout with --dry-run.");

  console.log("");
  console.log("Sample parsed rows (check employees/revenue look plausible):");
  for (const r of samples) console.log(`  CUI ${r.cui}  CAEN ${r.caen}  employees ${r.employees}  revenue ${r.revenueRon.toLocaleString("ro-RO")} RON  profit ${r.profitRon.toLocaleString("ro-RO")} RON`);
  console.log(`import done — scanned=${scanned}  matched=${matched}  uploaded=${uploaded}  batches=${batches}  malformed=${skippedMalformed}  implausible=${implausible}  ${args.dryRun ? "(DRY RUN — no Convex writes)" : ""}`);

  if (!args.dryRun) {
    await fs.writeFile(
      paths.mfpImportMarker(args.year),
      JSON.stringify({ year: args.year, scanned, matched, uploaded, importedAt: new Date().toISOString() }, null, 2),
      "utf8",
    );
  }
  await log.info("mfp_import_done", { scanned, matched, uploaded, batches, dryRun: args.dryRun });
}

main().catch(err => { console.error("Fatal:", err); process.exit(1); });
