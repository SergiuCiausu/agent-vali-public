/**
 * Deterministic synthetic signals for development mode.
 * Used when no paid API key is set and the pipeline needs plausible-looking
 * emails / phones to exercise the downstream flow (drafting, sending, etc.).
 */

function hash(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = ((h << 5) - h + seed.charCodeAt(i)) | 0;
  return h;
}

export function synthesizePhoneRO(seed: string): string {
  const n = (Math.abs(hash(seed)) % 100_000_000).toString().padStart(8, "0");
  return `+407${n.slice(0, 2)}${n.slice(2, 5)}${n.slice(5, 8)}`;
}

export function synthesizeEmail(firstName: string | null, lastName: string | null, domain: string | null): string | null {
  if (!domain || !firstName) return null;
  const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  const first = strip(firstName);
  const last = lastName ? strip(lastName) : "";
  if (!first) return null;
  const local = last ? `${first}.${last}` : first;
  return `${local}@${domain}`;
}
