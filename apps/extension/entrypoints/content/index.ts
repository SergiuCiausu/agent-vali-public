import type { PageContext, ToContent } from "@/lib/messages";
import { DEFAULTS, readSettings, type Corner, type Settings } from "@/lib/settings";

/**
 * The corner button and the chat panel on every site (docs/extension-plan.md
 * §2a, X4). Everything sits in a closed shadow root so the page can't reach
 * it, and the chat itself is an iframe of the extension's panel.html, which
 * the page can't read at all. Plain DOM, no framework: this runs on every page.
 */
export default defineContentScript({
  matches: ["<all_urls>"],
  runAt: "document_idle",
  main() {
    if (window.top !== window) return;

    const host = document.createElement("agent-vali-root");
    host.style.cssText = "all: initial; position: fixed; z-index: 2147483646; inset: auto;";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>${CSS}</style>
      <button class="fab" type="button" aria-label="Deschide asistentul Agent Vali (Alt+J)" aria-expanded="false" title="Agent Vali (Alt+J)">${ICON}</button>
      <div class="panel" role="dialog" aria-label="Asistentul Agent Vali" hidden></div>`;
    const fab = root.querySelector<HTMLButtonElement>(".fab")!;
    const panel = root.querySelector<HTMLDivElement>(".panel")!;
    let frame: HTMLIFrameElement | null = null;
    let open = false;

    function place(corner: Corner) {
      root.host.setAttribute("data-corner", corner);
    }

    function applySettings(s: Settings) {
      place(s.corner);
      const hiddenHere = s.hiddenSites.includes(location.hostname);
      fab.hidden = !s.enabled || hiddenHere;
    }

    function show() {
      if (!frame) {
        frame = document.createElement("iframe");
        frame.src = browser.runtime.getURL("/panel.html");
        frame.title = "Agent Vali";
        frame.allow = "clipboard-write";
        panel.append(frame);
      }
      panel.hidden = false;
      open = true;
      fab.setAttribute("aria-expanded", "true");
      frame.focus();
    }

    function hide() {
      if (!open) return;
      panel.hidden = true;
      open = false;
      fab.setAttribute("aria-expanded", "false");
      if (!fab.hidden) fab.focus();
    }

    const toggle = () => (open ? hide() : show());
    fab.addEventListener("click", toggle);
    // Esc from the page side (the panel handles Esc inside the iframe itself).
    root.addEventListener("keydown", (e) => {
      if ((e as KeyboardEvent).key === "Escape") hide();
    });

    browser.runtime.onMessage.addListener((message: ToContent, sender, sendResponse) => {
      if (sender.id !== browser.runtime.id) return;
      if (message.type === "toggle") toggle();
      if (message.type === "close") hide();
      if (message.type === "get-page") {
        sendResponse(readPage());
        return;
      }
    });

    browser.storage.onChanged.addListener((changes, area) => {
      if (area === "sync" && changes.settings) applySettings({ ...DEFAULTS, ...(changes.settings.newValue as Partial<Settings>) });
    });

    void readSettings().then((s) => {
      applySettings(s);
      document.documentElement.append(host);
    });
  },
});

/** Only on request, when the user attaches the page (X3). Trimmed; the server caps it again. */
function readPage(): PageContext {
  const selection = window.getSelection()?.toString().trim() ?? "";
  const body = (document.body?.innerText ?? "").replace(/\n{3,}/g, "\n\n").trim();
  const text = selection ? `Text selectat:\n${selection.slice(0, 3000)}\n\nPagina:\n${body.slice(0, 5000)}` : body.slice(0, 8000);
  return { url: location.href, title: document.title, text };
}

const ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>`;

// Token values from packages/ui/src/theme.css; the shadow root can't see the page's or Tailwind's CSS.
const CSS = `
:host { --brand: #c2410c; --brand-hover: #a3360a; --surface: #ffffff; --line: #e6e2dd; --shadow: 0 12px 32px -6px rgb(26 21 18 / 0.12); }
:host([data-corner="br"]) .fab { right: 20px; bottom: 20px; }
:host([data-corner="bl"]) .fab { left: 20px; bottom: 20px; }
:host([data-corner="tr"]) .fab { right: 20px; top: 20px; }
:host([data-corner="tl"]) .fab { left: 20px; top: 20px; }
:host([data-corner="br"]) .panel { right: 20px; bottom: 80px; }
:host([data-corner="bl"]) .panel { left: 20px; bottom: 80px; }
:host([data-corner="tr"]) .panel { right: 20px; top: 80px; }
:host([data-corner="tl"]) .panel { left: 20px; top: 80px; }
.fab { position: fixed; width: 48px; height: 48px; border-radius: 50%; border: 0; padding: 0; display: grid; place-items: center;
  background: var(--brand); color: #fff; cursor: pointer; box-shadow: var(--shadow); transition: background-color 150ms ease, transform 150ms ease; }
.fab:hover { background: var(--brand-hover); }
.fab:active { transform: scale(0.96); }
.fab:focus-visible { outline: 2px solid var(--brand); outline-offset: 3px; }
.fab[hidden] { display: none; }
.panel { position: fixed; width: 400px; height: min(640px, calc(100vh - 100px)); border-radius: 12px; overflow: hidden;
  background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow); }
.panel[hidden] { display: none; }
.panel iframe { width: 100%; height: 100%; border: 0; display: block; }
@media (max-width: 480px) {
  .panel { inset: 0 !important; width: 100vw; height: 100vh; border-radius: 0; border: 0; }
}
@media (prefers-reduced-motion: reduce) { .fab { transition: none; } }
`;
