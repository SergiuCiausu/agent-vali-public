import { APP_URL, type FromPanel, type ToContent } from "@/lib/messages";
import { ALARM, openFromNotification, poll } from "@/lib/notifications";

/**
 * Opens the panel from the toolbar icon and Alt+J, and relays the panel's
 * requests (close, read the page) to the content script of its tab. Pages
 * where content scripts can't run (chrome://, the Web Store) get the web
 * app's /assistant in a new tab instead.
 */
// An ES-module service worker: Clerk (notifications) loads parts of itself lazily,
// which a single IIFE file cannot hold.
export default defineBackground({
  type: "module",
  main() {
  async function toggle(tab: Browser.tabs.Tab | undefined) {
    if (tab?.id === undefined) return;
    try {
      await browser.tabs.sendMessage(tab.id, { type: "toggle" } satisfies ToContent);
    } catch {
      await browser.tabs.create({ url: `${APP_URL}/assistant` });
    }
  }

  browser.action.onClicked.addListener((tab) => void toggle(tab));

  // X10: badge + Chrome notifications, every minute.
  void browser.alarms.create(ALARM, { periodInMinutes: 1 });
  browser.alarms.onAlarm.addListener((a) => {
    if (a.name === ALARM) void poll();
  });
  browser.notifications.onClicked.addListener(openFromNotification);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.settings) void poll();
  });
  void poll();
  browser.commands.onCommand.addListener(async (command, tab) => {
    if (command !== "toggle-assistant") return;
    const target = tab ?? (await browser.tabs.query({ active: true, currentWindow: true }))[0];
    await toggle(target);
  });

  browser.runtime.onMessage.addListener((message: FromPanel, sender, sendResponse) => {
    // Only our own pages (the panel iframe) may ask; content scripts and web pages can't.
    if (sender.id !== browser.runtime.id || !sender.url?.startsWith(browser.runtime.getURL("/"))) return;
    const tabId = sender.tab?.id;
    if (tabId === undefined) return;
    if (message.type === "close-panel") {
      void browser.tabs.sendMessage(tabId, { type: "close" } satisfies ToContent);
      return;
    }
    if (message.type === "get-page") {
      browser.tabs
        .sendMessage(tabId, { type: "get-page" } satisfies ToContent)
        .then(sendResponse, () => sendResponse(null));
      return true; // async response
    }
  });
  },
});
