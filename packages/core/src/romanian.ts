/**
 * Romanian text helpers. Supplier emails and pasted WhatsApp text often
 * carry the Turkish cedilla lookalikes (ş ţ) instead of the comma-below
 * letters (ș ț). Stage names must compare equal regardless, and search must
 * match "comanda" against "Comandă".
 */

const CEDILLA_TO_COMMA: Record<string, string> = {
  "\u015F": "\u0219", // ş -> ș
  "\u015E": "\u0218", // Ş -> Ș
  "\u0163": "\u021B", // ţ -> ț
  "\u0162": "\u021A", // Ţ -> Ț
};

/** Replace cedilla lookalikes with the correct comma-below letters. */
export function fixDiacritics(text: string): string {
  return text.replace(/[\u015E\u015F\u0162\u0163]/g, (ch) => CEDILLA_TO_COMMA[ch] ?? ch);
}

/** Lowercase, strip all diacritics and collapse whitespace: a key for search and matching. */
export function foldForSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
