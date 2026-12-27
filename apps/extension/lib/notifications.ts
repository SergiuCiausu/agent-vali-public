import { createClerkClient } from "@clerk/chrome-extension/client";
import { APP_URL } from "./messages";
import { readSettings } from "./settings";

/**
 * X10: the web app's unread notifications (new need, client reply, order
 * late) as the toolbar badge and Chrome notifications. Polled every minute
 * from the background worker with the user's Clerk session; off when the
 * user turns notifications off in the panel's settings.
 */

const PUBLISHABLE_KEY = import.meta.env.WXT_CLERK_PUBLISHABLE_KEY as string | undefined;
const SYNC_HOST = (import.meta.env.WXT_CLERK_SYNC_HOST as string | undefined) ?? APP_URL;

export const ALARM = "notifications";

type Item = { id: string; kind: string; title: string; body: string; dealId: string | null; createdAt: number };

type Clerk = Awaited<ReturnType<typeof createClerkClient>>;
let clerk: Promise<Clerk> | null = null;

async function sessionToken(): Promise<string | null> {
  if (!PUBLISHABLE_KEY) return null;
  clerk ??= createClerkClient({ publishableKey: PUBLISHABLE_KEY, syncHost: SYNC_HOST, background: true });
  try {
    const c = await clerk;
    return (await c.session?.getToken()) ?? null;
  } catch {
    clerk = null;
    return null;
  }
}

async function setBadge(count: number) {
  await browser.action.setBadgeText({ text: count > 0 ? (count > 99 ? "99+" : String(count)) : "" });
  if (count > 0) await browser.action.setBadgeBackgroundColor({ color: "#b3152f" });
}

/** One poll: badge count, and a Chrome notification for each unread item newer than the last one shown. */
export async function poll(): Promise<void> {
  const settings = await readSettings();
  if (!settings.notifications) return void (await setBadge(0));
  const token = await sessionToken();
  if (!token) return void (await setBadge(0));
  let data: { count: number; latest: Item[] };
  try {
    const r = await fetch(`${APP_URL}/api/notifications`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) return;
    data = (await r.json()) as { count: number; latest: Item[] };
  } catch {
    return; // Offline or the app is down: keep the last badge.
  }
  await setBadge(data.count);

  const { lastShown } = (await browser.storage.local.get("lastShown")) as { lastShown?: number };
  const newest = Math.max(0, ...data.latest.map((n) => n.createdAt));
  // First run: start from now, don't replay old notifications.
  if (lastShown === undefined) return void (await browser.storage.local.set({ lastShown: newest }));
  const fresh = data.latest.filter((n) => n.createdAt > lastShown).reverse();
  for (const n of fresh) {
    await browser.notifications.create(`av|${n.dealId ?? ""}|${n.id}`, {
      type: "basic",
      iconUrl: browser.runtime.getURL("/icon/128.png"),
      title: n.title,
      message: n.body || " ",
      priority: n.kind === "order_late" ? 1 : 0,
    });
  }
  if (fresh.length) await browser.storage.local.set({ lastShown: newest });
}

/** A click opens the deal in the web app, with the popup that explains the notification (or the notifications page). */
export function openFromNotification(id: string) {
  const [prefix, dealId, notificationId] = id.split("|");
  if (prefix !== "av") return;
  const url = dealId && /^[a-z0-9]+$/i.test(dealId) ? `${APP_URL}/deals/${dealId}${notificationId && /^[a-z0-9]+$/i.test(notificationId) ? `?n=${notificationId}` : ""}` : `${APP_URL}/notifications`;
  void browser.tabs.create({ url });
  void browser.notifications.clear(id);
}
