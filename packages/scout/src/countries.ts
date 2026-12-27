/**
 * Countries the supplier finder searches (find-providers). Each EU country is
 * searched in its own language, from that country (web search user_location),
 * because a German distributor is found with a German query.
 */

export type Country = {
  /** ISO 3166-1 alpha-2, lowercase. */
  code: string;
  /** Name in Romanian, for output. */
  name: string;
  /** Language the search runs in, in English (the model reads it). */
  language: string;
};

export const EU_COUNTRIES: readonly Country[] = [
  { code: "ro", name: "România", language: "Romanian" },
  { code: "hu", name: "Ungaria", language: "Hungarian" },
  { code: "bg", name: "Bulgaria", language: "Bulgarian" },
  { code: "de", name: "Germania", language: "German" },
  { code: "at", name: "Austria", language: "German" },
  { code: "it", name: "Italia", language: "Italian" },
  { code: "pl", name: "Polonia", language: "Polish" },
  { code: "cz", name: "Cehia", language: "Czech" },
  { code: "sk", name: "Slovacia", language: "Slovak" },
  { code: "si", name: "Slovenia", language: "Slovenian" },
  { code: "hr", name: "Croația", language: "Croatian" },
  { code: "gr", name: "Grecia", language: "Greek" },
  { code: "fr", name: "Franța", language: "French" },
  { code: "es", name: "Spania", language: "Spanish" },
  { code: "pt", name: "Portugalia", language: "Portuguese" },
  { code: "nl", name: "Țările de Jos", language: "Dutch" },
  { code: "be", name: "Belgia", language: "Dutch or French" },
  { code: "lu", name: "Luxemburg", language: "French or German" },
  { code: "dk", name: "Danemarca", language: "Danish" },
  { code: "se", name: "Suedia", language: "Swedish" },
  { code: "fi", name: "Finlanda", language: "Finnish" },
  { code: "ee", name: "Estonia", language: "Estonian" },
  { code: "lv", name: "Letonia", language: "Latvian" },
  { code: "lt", name: "Lituania", language: "Lithuanian" },
  { code: "ie", name: "Irlanda", language: "English" },
  { code: "cy", name: "Cipru", language: "Greek" },
  { code: "mt", name: "Malta", language: "English" },
];

/**
 * `--scope eu`: Romania, its neighbours and the big distribution markets
 * nearby. `--countries all` takes every EU country.
 */
export const EU_SCOPE = ["ro", "hu", "bg", "de", "at", "it", "pl", "cz"] as const;

export function countryOf(code: string): Country | null {
  return EU_COUNTRIES.find((c) => c.code === code.trim().toLowerCase()) ?? null;
}

/**
 * Countries for a scope or an explicit list. Romania always comes first when
 * present; unknown codes are returned so the caller can say which.
 */
export function pickCountries(scope: "ro" | "eu", list?: string | null): { countries: Country[]; unknown: string[] } {
  const codes = list?.trim()
    ? list.trim().toLowerCase() === "all"
      ? EU_COUNTRIES.map((c) => c.code)
      : list.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
    : scope === "eu"
      ? [...EU_SCOPE]
      : ["ro"];
  const unknown = codes.filter((c) => !countryOf(c));
  const countries = [...new Set(codes)].map(countryOf).filter((c): c is Country => !!c);
  countries.sort((a, b) => (a.code === "ro" ? -1 : b.code === "ro" ? 1 : 0));
  return { countries, unknown };
}
