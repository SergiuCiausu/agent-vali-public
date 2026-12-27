/**
 * Which opportunity a tool call is about, from its input. The chat's tabs need
 * it before there is a result: a change waiting for "Confirmă", a call that
 * failed. Pure: the route sends it with the call, and a stored conversation
 * reads it again from the saved input.
 */
export function dealIn(tool: string, input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const i = input as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  return text(i.dealId);
}
