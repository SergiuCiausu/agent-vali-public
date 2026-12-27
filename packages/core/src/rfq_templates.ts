/**
 * Price-request email templates for outreach to many suppliers at once
 * (docs/outreach-plan.md, step 1). Fully deterministic: no Claude, no I/O.
 * The same template and context always give the same email.
 *
 * Syntax: `{{name}}` (spaces inside the braces are allowed). Rules:
 * - a line holding an optional placeholder that is empty is dropped whole,
 *   so "Livrarea ar fi la {{loc_livrare}}." disappears instead of dangling;
 * - in the subject (one line) an empty optional placeholder becomes "";
 * - an unknown placeholder, a stray "{{" / "}}", or a required placeholder
 *   with no value is an error, and the email must not be sent;
 * - values are inserted once and never re-read, so a supplier name or piece
 *   that contains "{{…}}" stays literal text.
 */
import { greeting, rfqSubject, type RfqItem } from "./rfq_text";

export type TemplateItem = RfqItem & { code?: string | null };

export type TemplateContext = {
  supplierName: string;
  contactPerson: string | null;
  items: TemplateItem[];
  senderName: string;
  senderCompany: string | null;
  senderPhone: string | null;
  deliveryPlace: string | null;
  replyByText: string | null; // already formatted, e.g. "joi, 27 noiembrie"
};

export const PLACEHOLDERS = {
  salut: { label: "Salut (Bună ziua, <prenume>,)", required: true },
  furnizor: { label: "Nume furnizor", required: true },
  contact: { label: "Persoană de contact", required: false },
  piese: { label: "Lista pieselor", required: true },
  piese_scurt: { label: "Piese pe scurt (pentru subiect)", required: true },
  nr_piese: { label: "Număr de piese", required: true },
  termen: { label: "Termen de răspuns", required: false },
  loc_livrare: { label: "Loc de livrare", required: false },
  expeditor: { label: "Numele tău", required: true },
  firma: { label: "Firma ta", required: false },
  telefon_expeditor: { label: "Telefonul tău", required: false },
} as const satisfies Record<string, { label: string; required: boolean }>;

export type PlaceholderName = keyof typeof PLACEHOLDERS;

const isPlaceholder = (name: string): name is PlaceholderName => Object.prototype.hasOwnProperty.call(PLACEHOLDERS, name);

export const RFQ_TEMPLATE_KEYS = ["standard", "urgent", "tehnic", "furnizor_nou", "volum"] as const;
export type RfqTemplateKey = (typeof RFQ_TEMPLATE_KEYS)[number];

export type RfqTemplate = { key: RfqTemplateKey; name: string; description: string; subject: string; body: string };

const ASKS_END = ["Livrarea ar fi la {{loc_livrare}}.", "Ne-ar ajuta un răspuns până {{termen}}."];
const SIGNATURE = ["", "Mulțumim,", "{{expeditor}}", "{{firma}}", "{{telefon_expeditor}}"];
const body = (...lines: string[]) => lines.join("\n");

export const RFQ_TEMPLATES: Record<RfqTemplateKey, RfqTemplate> = {
  standard: {
    key: "standard",
    name: "Standard",
    description: "Cererea obișnuită: preț unitar, termen de livrare, transport, valabilitate.",
    subject: "Cerere de ofertă: {{piese_scurt}}",
    body: body(
      "{{salut}}",
      "",
      "Vă rugăm să ne transmiteți o ofertă de preț pentru:",
      "",
      "{{piese}}",
      "",
      "Vă rugăm să precizați pentru fiecare poziție prețul unitar (cu sau fără TVA), termenul de livrare, costul transportului și valabilitatea ofertei.",
      ...ASKS_END,
      ...SIGNATURE,
    ),
  },
  urgent: {
    key: "urgent",
    name: "Urgent",
    description: "Scurtă, cere răspuns rapid și disponibilitatea în stoc.",
    subject: "Urgent: cerere de ofertă – {{piese_scurt}}",
    body: body(
      "{{salut}}",
      "",
      "Avem nevoie urgent de o ofertă de preț pentru:",
      "",
      "{{piese}}",
      "",
      "Vă rugăm să ne spuneți prețul unitar, dacă produsele sunt în stoc și în cât timp le puteți livra.",
      "Ne-ar ajuta mult un răspuns până {{termen}}.",
      "Livrarea ar fi la {{loc_livrare}}.",
      ...SIGNATURE,
    ),
  },
  tehnic: {
    key: "tehnic",
    name: "Tehnică",
    description: "Cere producătorul, codul exact, echivalențele și fișa tehnică.",
    subject: "Cerere de ofertă și date tehnice: {{piese_scurt}}",
    body: body(
      "{{salut}}",
      "",
      "Vă rugăm să ne transmiteți o ofertă de preț pentru pozițiile de mai jos:",
      "",
      "{{piese}}",
      "",
      "Pentru fiecare poziție, vă rugăm să ne spuneți:",
      "- producătorul și codul exact al produsului oferit;",
      "- dacă este produsul cerut sau un echivalent (și, în acest caz, prin ce diferă);",
      "- fișa tehnică sau documentația, dacă o aveți;",
      "- prețul unitar (cu sau fără TVA), termenul de livrare și costul transportului.",
      "",
      ...ASKS_END,
      ...SIGNATURE,
    ),
  },
  furnizor_nou: {
    key: "furnizor_nou",
    name: "Furnizor nou",
    description: "Primul contact: cere și condițiile de plată și cantitatea minimă.",
    subject: "Colaborare nouă – cerere de ofertă: {{piese_scurt}}",
    body: body(
      "{{salut}}",
      "",
      "Vă contactăm pentru prima dată: am dori să lucrăm cu {{furnizor}} și vă rugăm să ne transmiteți o ofertă de preț pentru:",
      "",
      "{{piese}}",
      "",
      "Vă rugăm să precizați prețul unitar (cu sau fără TVA), termenul de livrare, costul transportului și valabilitatea ofertei, precum și condițiile de plată pentru un client nou (avans, termen de plată) și cantitatea minimă de comandă, dacă există.",
      ...ASKS_END,
      "",
      "Dacă nu sunteți persoana potrivită, vă rugăm să ne îndrumați către colegul care se ocupă de oferte.",
      ...SIGNATURE,
    ),
  },
  volum: {
    key: "volum",
    name: "Cantități mari",
    description: "Pentru volume sau comenzi repetate: prețuri pe trepte de cantitate.",
    subject: "Cerere de ofertă pentru cantități mari: {{piese_scurt}}",
    body: body(
      "{{salut}}",
      "",
      "Vă rugăm să ne transmiteți o ofertă de preț pentru:",
      "",
      "{{piese}}",
      "",
      "Pentru că avem nevoie de cantități mai mari sau de comenzi repetate, vă rugăm să ne spuneți:",
      "- prețul unitar pe trepte de cantitate;",
      "- reducerile pentru comenzi repetate sau pentru un contract-cadru;",
      "- termenul de livrare pentru fiecare treaptă și costul transportului;",
      "- valabilitatea ofertei.",
      "",
      ...ASKS_END,
      ...SIGNATURE,
    ),
  },
};

export function getRfqTemplate(key: string): RfqTemplate | null {
  return (RFQ_TEMPLATE_KEYS as readonly string[]).includes(key) ? RFQ_TEMPLATES[key as RfqTemplateKey] : null;
}

// -----------------------------------------------------------------------------

function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : String(n).replace(".", ",");
}

const oneLine = (s: string | null | undefined) => (s ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();

export function templateItemLine(it: TemplateItem, i: number): string {
  const qty = it.qty !== null ? ` – ${formatQty(it.qty)} ${oneLine(it.unit) || "buc"}` : "";
  const specs = oneLine(it.specs) ? ` (${oneLine(it.specs)})` : "";
  const code = oneLine(it.code) ? ` – cod ${oneLine(it.code)}` : "";
  return `${i + 1}. ${oneLine(it.description)}${qty}${specs}${code}`;
}

/** Every placeholder's value for one supplier; "" means "no value". */
export function placeholderValues(c: TemplateContext): Record<PlaceholderName, string> {
  const items = c.items.filter((it) => oneLine(it.description));
  const contact = oneLine(c.contactPerson) || null;
  return {
    salut: greeting(contact),
    furnizor: oneLine(c.supplierName),
    contact: contact ?? "",
    piese: items.map(templateItemLine).join("\n"),
    piese_scurt: items.length ? rfqSubject(items.map((it) => ({ ...it, description: oneLine(it.description) }))).replace(/^Cerere de ofertă: /, "") : "",
    nr_piese: items.length ? String(items.length) : "",
    termen: oneLine(c.replyByText),
    loc_livrare: oneLine(c.deliveryPlace),
    expeditor: oneLine(c.senderName),
    firma: oneLine(c.senderCompany),
    telefon_expeditor: oneLine(c.senderPhone),
  };
}

const TOKEN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

function tokensOf(text: string): string[] {
  return [...text.matchAll(TOKEN)].map((m) => m[1]!);
}

function hasStrayBraces(text: string): boolean {
  const rest = text.replace(TOKEN, "");
  return rest.includes("{{") || rest.includes("}}");
}

export type TemplateCheck = { errors: string[]; warnings: string[] };

/** Checks a template without any supplier data (for the editor). */
export function validateTemplate(tpl: { subject: string; body: string }): TemplateCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!tpl.subject.trim()) errors.push("Subiectul e gol.");
  if (!tpl.body.trim()) errors.push("Textul e gol.");
  const unknown = [...new Set([...tokensOf(tpl.subject), ...tokensOf(tpl.body)].filter((n) => !isPlaceholder(n)))];
  if (unknown.length) errors.push(`Câmpuri necunoscute: ${unknown.map((n) => `{{${n}}}`).join(", ")}.`);
  if (hasStrayBraces(tpl.subject) || hasStrayBraces(tpl.body)) errors.push("Acolade neînchise: fiecare câmp se scrie {{nume}}.");
  if (/[\r\n]/.test(tpl.subject)) errors.push("Subiectul trebuie să fie pe un singur rând.");
  if (tokensOf(tpl.subject).includes("piese")) errors.push("{{piese}} e o listă pe mai multe rânduri; în subiect folosește {{piese_scurt}}.");
  if (tpl.body.trim() && !tokensOf(tpl.body).includes("piese")) warnings.push("Textul nu conține {{piese}}: furnizorul nu va vedea lista pieselor.");
  return { errors, warnings };
}

export type RenderResult = { ok: true; subject: string; body: string } | { ok: false; errors: string[] };

const SUBJECT_MAX = 200;

/** Fills a template for one supplier. Errors mean: don't send this email. */
export function renderTemplate(tpl: { subject: string; body: string }, c: TemplateContext): RenderResult {
  const check = validateTemplate(tpl);
  if (check.errors.length) return { ok: false, errors: check.errors };

  const values = placeholderValues(c);
  const used = new Set([...tokensOf(tpl.subject), ...tokensOf(tpl.body)] as PlaceholderName[]);
  const missing = [...used].filter((n) => PLACEHOLDERS[n].required && !values[n]);
  if (missing.length) {
    return { ok: false, errors: missing.map((n) => `Lipsește valoarea pentru {{${n}}} (${PLACEHOLDERS[n].label}).`) };
  }

  const fill = (text: string) => text.replace(TOKEN, (_, n: string) => values[n as PlaceholderName]);

  const subject = oneLine(fill(tpl.subject)).slice(0, SUBJECT_MAX);
  if (!subject) return { ok: false, errors: ["Subiectul iese gol."] };

  const lines: string[] = [];
  for (const line of tpl.body.replace(/\r\n?/g, "\n").split("\n")) {
    const names = tokensOf(line) as PlaceholderName[];
    if (names.some((n) => !values[n])) continue; // only optional ones can be empty here
    lines.push(fill(line).replace(/[ \t]+$/, ""));
  }
  const out = lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\n+$/g, "");
  if (!out.trim()) return { ok: false, errors: ["Textul iese gol."] };
  return { ok: true, subject, body: out };
}
