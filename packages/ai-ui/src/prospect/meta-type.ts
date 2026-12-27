/**
 * How the chat names a prospecting tool (lead-discovery, docs/commander-plan.md step 6):
 * - running: the line while it works ("Caut firme…");
 * - steps: write tools only, the name of the change (the checkmarks, STEP_NAMES);
 * - titles: read tools, the title of the card that shows the result.
 * Every write tool is in `steps`; nothing else is (parity.smoke.test.ts).
 */
export type ProspectMeta = {
  running: Record<string, string>;
  steps: Record<string, string>;
  titles: Record<string, string>;
};
