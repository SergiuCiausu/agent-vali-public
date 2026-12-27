import { commanderUrl, isReadOnly, query } from "./_readOnly";

/** For the banner: is the app read-only (cutover to agent-vali), and where the new app is. No data. */
export const status = query({
  args: {},
  handler: async () => ({ readOnly: isReadOnly(), url: isReadOnly() ? commanderUrl() : null }),
});
