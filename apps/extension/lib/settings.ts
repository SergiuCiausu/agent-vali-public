/** Button settings, in chrome.storage.sync so they follow the user's Chrome profile (X4). */
export type Corner = "br" | "bl" | "tr" | "tl";
/** notifications: X10, the badge and Chrome notifications (can be turned off). */
export type Settings = { enabled: boolean; corner: Corner; hiddenSites: string[]; notifications: boolean };

export const DEFAULTS: Settings = { enabled: true, corner: "br", hiddenSites: [], notifications: true };
export const CORNERS: Corner[] = ["br", "bl", "tl", "tr"];

export async function readSettings(): Promise<Settings> {
  const stored = (await browser.storage.sync.get("settings")).settings as Partial<Settings> | undefined;
  return { ...DEFAULTS, ...stored };
}

export async function writeSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await readSettings()), ...patch };
  await browser.storage.sync.set({ settings: next });
  return next;
}
