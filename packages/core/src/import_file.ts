/**
 * Read an uploaded table (CSV/TSV/TXT or .xlsx) as text for parseTable,
 * keeping Romanian diacritics. .xlsx is always Unicode; a CSV may be UTF-8
 * or, when Excel saved it as "CSV (delimitat de virgule)", Windows-1250.
 */
import { xlsxToRows } from "./xlsx_text";

export type ImportFileText = { text: string; lostDiacritics: boolean };

/** UTF-8 when the bytes are valid UTF-8, else Windows-1250 (Romanian Excel's "ANSI"). */
export function decodeTextFile(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Windows-1250 has ş/ţ with a cedilla; Romanian is written with a comma below.
    text = new TextDecoder("windows-1250").decode(bytes).replace(/ş/g, "ș").replace(/Ş/g, "Ș").replace(/ţ/g, "ț").replace(/Ţ/g, "Ț");
  }
  return text.replace(/^﻿/, "");
}

/**
 * True when the text looks saved in a code page without ă/ș/ț, which turned
 * them into "?" ("Produc?tor", "Rulmen?i"): the letters can't be recovered.
 */
export function hasLostDiacritics(text: string): boolean {
  return (text.match(/\p{L}\?\p{L}/gu)?.length ?? 0) >= 2;
}

/** Rows as tab-separated text that parseTable reads back to the same cells. */
export function rowsToTsv(rows: string[][]): string {
  const cell = (v: string) => (/["\t\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(cell).join("\t")).join("\n");
}

export function isXlsxName(name: string): boolean {
  return /\.xlsx$/i.test(name);
}

/** An uploaded file's text for the import box. Throws on a broken .xlsx. */
export function importFileText(name: string, bytes: Uint8Array): ImportFileText {
  const text = isXlsxName(name) ? rowsToTsv(xlsxToRows(bytes)) : decodeTextFile(bytes);
  return { text, lostDiacritics: hasLostDiacritics(text) };
}
