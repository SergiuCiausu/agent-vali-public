/**
 * find-providers output as a CSV the supplier import reads (Furnizori →
 * Importă). The first columns have the import's own headers, so its mapping
 * step guesses them; the rest are for reading and are skipped on import.
 * Semicolons and a BOM, as Excel in Romanian expects.
 */
import { FILTER_LABEL, TYPE_LABEL, type FoundSupplier } from "./discover.ts";

const IMPORT_HEADERS = ["Nume furnizor", "Site", "Email", "Telefon", "Categorii", "Mărci", "Observații"] as const;
const EXTRA_HEADERS = ["Țară", "Rol", "Verificat", "Existent", "Pagina produsului", "Preț", "Stoc", "B2B", "Livrare RO", "Cod fiscal", "Oraș", "Filtre", "Respins pentru", "Probleme"] as const;
export const CSV_HEADERS = [...IMPORT_HEADERS, ...EXTRA_HEADERS];

const cell = (v: string | number | null | undefined) => {
  const s = v == null ? "" : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function verifiedText(s: FoundSupplier): string {
  if (s.verified) return "da";
  if (!s.reachable) return "neverificat: site închis";
  return s.proofOk === false ? "neverificat: pagina nu arată produsul" : "neverificat: fără pagină de produs";
}

export function suppliersCsv(rows: FoundSupplier[], o: { category?: string | null; foundOn: string; query: string }): string {
  const lines = [CSV_HEADERS.join(";")];
  for (const s of rows) {
    const notes = [`Găsit cu find-providers pe ${o.foundOn} pentru „${o.query}”: ${TYPE_LABEL[s.type]}, ${s.country.toUpperCase()}.`, s.why, s.proofUrl ? `Vinde: ${s.proofUrl}` : null]
      .filter(Boolean)
      .join(" ");
    const price = s.price ? `${s.price.value} ${s.price.currency ?? ""}${s.price.vatIncluded === true ? " cu TVA" : s.price.vatIncluded === false ? " fără TVA" : ""}`.trim() : (s.priceHidden ?? "");
    lines.push(
      [
        s.name,
        s.website,
        s.emails.join(", "),
        s.phones.join(", "),
        o.category ?? "",
        s.brands.join(", "),
        notes,
        s.country.toUpperCase(),
        TYPE_LABEL[s.type],
        verifiedText(s),
        s.existing ? `existent: ${s.existing}` : "nou",
        s.proofUrl ?? "",
        price,
        s.stock ?? "",
        s.b2b ?? "",
        s.shipsRo ?? "",
        s.companyId ?? "",
        s.city ?? "",
        s.filters.map((x) => `${FILTER_LABEL[x.filter]}: ${x.result}${x.note ? ` (${x.note})` : ""}`).join("; "),
        s.rejectedBy.map((n) => FILTER_LABEL[n]).join(", "),
        s.notes.join("; "),
      ]
        .map(cell)
        .join(";"),
    );
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}
