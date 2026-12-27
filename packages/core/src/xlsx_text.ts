/**
 * An .xlsx price list as plain text (one tab-separated line per row, one
 * block per sheet), for Claude to read. Claude takes PDFs and images
 * directly, not spreadsheets. Values only: no formulas, styles or dates
 * conversion (dates stay Excel serial numbers, prices are what matters).
 */
import { strFromU8, unzipSync } from "fflate";

const MAX_CELLS = 20_000;
const MAX_CHARS = 60_000;

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

/** "AB12" → column index 27 (0-based). */
function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function sharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const out: string[] = [];
  for (const si of xml.match(/<si\b[\s\S]*?<\/si>/g) ?? []) {
    const parts = [...si.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1] ?? ""));
    out.push(parts.join(""));
  }
  return out;
}

function sheetNames(workbook: string | undefined): string[] {
  return [...(workbook ?? "").matchAll(/<sheet\b[^>]*name="([^"]*)"/g)].map((m) => decodeXml(m[1] ?? ""));
}

type Sheet = { name: string; rows: string[][] };

/** Every sheet's rows of cell text, gaps kept as "" and empty rows dropped. */
function readSheets(bytes: Uint8Array, maxCells: number): Sheet[] {
  const files = unzipSync(bytes, { filter: (f) => f.name.startsWith("xl/") && f.name.endsWith(".xml") && f.originalSize < 20_000_000 });
  const read = (name: string) => (files[name] ? strFromU8(files[name]!) : undefined);
  const strings = sharedStrings(read("xl/sharedStrings.xml"));
  const names = sheetNames(read("xl/workbook.xml"));
  const sheets = Object.keys(files)
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]));

  const out: Sheet[] = [];
  let cells = 0;
  for (const [i, name] of sheets.entries()) {
    const xml = read(name)!;
    const rows: string[][] = [];
    for (const row of xml.match(/<row\b[\s\S]*?<\/row>/g) ?? []) {
      const values: string[] = [];
      for (const c of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        if (++cells > maxCells) break;
        const attrs = c[1] ?? "";
        const inner = c[2] ?? "";
        const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
        const type = /\bt="(\w+)"/.exec(attrs)?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        let text = "";
        if (type === "s" && v !== undefined) text = strings[Number(v)] ?? "";
        else if (type === "inlineStr") text = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1] ?? "")).join("");
        else if (v !== undefined) text = decodeXml(v);
        const col = ref ? columnIndex(ref) : values.length;
        while (values.length < col) values.push("");
        values[col] = text.trim();
      }
      if (values.some(Boolean)) rows.push(values);
    }
    out.push({ name: names[i] ?? `Foaia ${i + 1}`, rows });
    if (cells > maxCells) break;
  }
  return out;
}

export function xlsxToText(bytes: Uint8Array): string {
  const blocks = readSheets(bytes, MAX_CELLS)
    .filter((s) => s.rows.length)
    .map((s) => `# ${s.name}\n${s.rows.map((r) => r.map((v) => v.replace(/[\t\r\n]+/g, " ")).join("\t").replace(/\t+$/, "")).join("\n")}`);
  const text = blocks.join("\n\n");
  return text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n[…tăiat]` : text;
}

/**
 * The first sheet that has data, as rows of cell text, for importing a table
 * (providers). Diacritics survive: .xlsx is always Unicode, unlike CSV.
 */
export function xlsxToRows(bytes: Uint8Array, maxCells = 200_000): string[][] {
  return readSheets(bytes, maxCells).find((s) => s.rows.length)?.rows ?? [];
}
