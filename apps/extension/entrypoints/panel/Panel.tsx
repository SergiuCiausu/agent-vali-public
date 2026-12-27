import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ClerkProvider, useAuth } from "@clerk/chrome-extension";
import { Bell, BellOff, EyeOff, LogIn, Move, Settings2, X } from "lucide-react";
import { AiChat, type PageContext } from "@agent-vali/ai-ui";
import { Button, buttonVariants, EmptyState } from "@agent-vali/ui";
import { APP_URL, type FromPanel } from "@/lib/messages";
import { CORNERS, readSettings, writeSettings, type Settings } from "@/lib/settings";

const PUBLISHABLE_KEY = import.meta.env.WXT_CLERK_PUBLISHABLE_KEY as string | undefined;
// The web app's host: the extension reuses its Clerk session (sign in once, in the app).
const SYNC_HOST = (import.meta.env.WXT_CLERK_SYNC_HOST as string | undefined) ?? APP_URL;

const send = (message: FromPanel) => browser.runtime.sendMessage(message);
const close = () => void send({ type: "close-panel" });

/** The chat panel, loaded in an iframe by the content script (docs/extension-plan.md §2a). */
export function Panel() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!PUBLISHABLE_KEY) {
    return <Message title="Extensia nu e configurată" description="Lipsește WXT_CLERK_PUBLISHABLE_KEY la build." />;
  }
  return (
    <ClerkProvider publishableKey={PUBLISHABLE_KEY} syncHost={SYNC_HOST} afterSignOutUrl={APP_URL}>
      <Chat />
    </ClerkProvider>
  );
}

function Chat() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [threadId, setThreadId] = useState<string | null | undefined>(undefined);

  // Reopening the panel continues the last conversation.
  useEffect(() => {
    void browser.storage.local.get("threadId").then((v) => setThreadId((v.threadId as string | undefined) ?? null));
  }, []);
  const onThreadChange = useCallback((id: string | null) => {
    void browser.storage.local.set({ threadId: id });
  }, []);

  const getPage = useCallback(async () => (await send({ type: "get-page" })) as PageContext | null, []);

  if (!isLoaded || threadId === undefined) return <p className="p-4 text-sm text-[var(--color-ink-500)]">Se încarcă…</p>;
  if (!isSignedIn) {
    return (
      <Message
        title="Conectează-te în aplicație"
        description="Asistentul folosește contul din aplicația Agent Vali. Conectează-te acolo, apoi redeschide chatul."
        action={
          <a href={`${APP_URL}/sign-in`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "primary", size: "sm" })}>
            <LogIn className="size-4" aria-hidden />
            Conectează-te
          </a>
        }
      />
    );
  }

  return (
    <AiChat
      transport={{ endpoint: `${APP_URL}/api/ai`, getToken: () => getToken(), surface: "extension" }}
      appUrl={APP_URL}
      newTab
      initialThreadId={threadId}
      onThreadChange={onThreadChange}
      getPage={getPage}
      autoFocus
      headerEnd={
        <>
          <ButtonSettings />
          <Button variant="ghost" size="sm" onClick={close} aria-label="Închide (Esc)">
            <X className="size-4" aria-hidden />
          </Button>
        </>
      }
    />
  );
}

/** Corner, hide on this site, show everywhere (X4). */
function ButtonSettings() {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [site, setSite] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void readSettings().then(setSettings);
    void send({ type: "get-page" }).then((p) => {
      const url = (p as PageContext | null)?.url;
      setSite(url ? new URL(url).hostname || null : null);
    });
  }, [open]);

  const hiddenHere = !!site && !!settings?.hiddenSites.includes(site);
  const item =
    "flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-sm text-[var(--color-ink-900)] hover:bg-[var(--color-ink-50)]";

  return (
    <div className="relative">
      <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Setări buton">
        <Settings2 className="size-4" aria-hidden />
      </Button>
      {open && settings && (
        <div className="absolute top-full right-0 z-10 mt-1 w-64 rounded-[var(--radius-md)] border border-[var(--color-ink-100)] bg-[var(--color-surface)] p-1 shadow-[var(--shadow-md)]">
          <button
            type="button"
            className={item}
            onClick={async () => setSettings(await writeSettings({ corner: CORNERS[(CORNERS.indexOf(settings.corner) + 1) % CORNERS.length] }))}
          >
            <Move className="size-4" aria-hidden />
            Mută butonul în alt colț
          </button>
          {site && (
            <button
              type="button"
              className={item}
              onClick={async () =>
                setSettings(
                  await writeSettings({
                    hiddenSites: hiddenHere ? settings.hiddenSites.filter((s) => s !== site) : [...settings.hiddenSites, site],
                  }),
                )
              }
            >
              <EyeOff className="size-4" aria-hidden />
              {hiddenHere ? `Arată butonul pe ${site}` : "Ascunde pe acest site"}
            </button>
          )}
          <button type="button" className={item} onClick={async () => setSettings(await writeSettings({ enabled: !settings.enabled }))}>
            <EyeOff className="size-4" aria-hidden />
            {settings.enabled ? "Ascunde butonul peste tot" : "Arată butonul pe toate site-urile"}
          </button>
          <button type="button" className={item} onClick={async () => setSettings(await writeSettings({ notifications: !settings.notifications }))}>
            {settings.notifications ? <BellOff className="size-4" aria-hidden /> : <Bell className="size-4" aria-hidden />}
            {settings.notifications ? "Oprește notificările" : "Pornește notificările"}
          </button>
          <p className="px-2 pt-1 text-xs text-[var(--color-ink-500)]">Alt+J sau iconița extensiei deschid chatul oricând.</p>
        </div>
      )}
    </div>
  );
}

function Message({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex justify-end p-2">
        <Button variant="ghost" size="sm" onClick={close} aria-label="Închide">
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      <div className="flex flex-1 items-center justify-center p-4">
        <EmptyState icon={LogIn} title={title} description={description} action={action} />
      </div>
    </div>
  );
}
