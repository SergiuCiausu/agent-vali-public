/**
 * Decides whether a lead's MFP row can stand in for that year's ANAF filing. Pure.
 *
 * The MFP file holds the same I1..I20 as ANAF `bilant`, so a year we already have
 * doesn't need a call. It also fills a year ANAF returned empty. A filing already
 * stored is never replaced.
 */
export interface MfpFilingInput {
  fiscalYear: number;
  caen: string;
  /** I1..I20 in order. Rows imported before this field existed have none. */
  indicators: number[] | null;
}

export interface MfpYearRow {
  year: number;
  indicators: Record<string, number>;
  caen: string;
}

const INDICATOR_COUNT = 20;

export function mfpYearToStore(
  mfp: MfpFilingInput | null | undefined,
  years: number[],
  stored: Array<{ year: number; empty: boolean }>,
): MfpYearRow | null {
  if (!mfp?.indicators || mfp.indicators.length !== INDICATOR_COUNT) return null;
  if (!years.includes(mfp.fiscalYear)) return null;
  if (stored.some((s) => s.year === mfp.fiscalYear && !s.empty)) return null;
  return {
    year: mfp.fiscalYear,
    indicators: Object.fromEntries(mfp.indicators.map((value, i) => [`I${i + 1}`, value])),
    caen: mfp.caen,
  };
}
