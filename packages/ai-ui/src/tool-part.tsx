import { Component, useContext, useEffect, useState, type ReactNode } from "react";
import { AlertCircle, Check, ChevronRight, Loader2, X } from "lucide-react";
import { Button, cn } from "@agent-vali/ui";
import { AppLink, DealsCard, DealSummary, LeadCard, LeadsCard, RangeCard } from "./cards/cards";
import { TodayCard } from "./cards/today-card";
import { isDeal, isDealList, isLead, isLeadList, isMatch, isOfferProgress, isRange, isToday, isWebResults, type DealCard as DealCardData, type DealDetail, type Lead, type MatchData, type OfferProgressData, type RangeData, type TodayData, type WebResultsData } from "./cards/data";
import { CompareCard, ProviderCard, ProvidersCard } from "./cards/supply";
import { isCompare, isProviderDetail, isProviderList, type CompareData, type ProviderDetail, type ProviderListRow } from "./cards/supply-data";
import { DealSearchCard, ItemSearchCard, NeedCard } from "./cards/need";
import { isDealNeed, isDealSearch, isItemSearch, type DealNeed, type DealSearchView, type ItemSearchView } from "./cards/need-data";
import { DealOrdersCard, DeliveriesCard, HistoryCard, KpisCard, NotificationsCard } from "./cards/orders";
import {
  isDealOrders, isDeliveries, isHistory, isKpis, isNotifications,
  type DealOrders, type DeliveryRow, type HistoryData, type KpiTile, type NotificationView,
} from "./cards/orders-data";
import { CardActionsContext } from "./cards/actions";
import { OfferProgressCard, ProviderMatchCard, WebFindsCard } from "./cards/suppliers";
import { RequestsCard } from "./cards/requests";
import { isRequests, type RequestsData } from "./cards/requests-data";
import { ResultCard } from "./cards/result";
import { ClarifyCard } from "./cards/clarify";
import { isItemScope, ItemScopeCard, type ItemScopeData } from "./cards/item-scope";
import { SiteProductsCard } from "./cards/site-products";
import { ChatFileCard, isChatFile, type ChatFileData } from "./cards/chat-file";
import { isClarify, isSiteProducts, type ClarifyData, type SiteProductsData } from "./cards/data";
import { stepOf } from "./steps";
import { PROSPECT_RUNNING, PROSPECT_STEPS } from "./prospect/meta";
import type { Part, ToolPartState } from "./use-chat";

const RUNNING: Record<string, string> = {
  getToday: "Mă uit la sarcinile de azi…",
  listTodos: "Mă uit în calendar…",
  findDeals: "Caut în oportunități…",
  getDeal: "Deschid oportunitatea…",
  searchLeads: "Caut în lead-uri…",
  getLead: "Deschid lead-ul…",
  findProviders: "Caut furnizori…",
  getProvider: "Deschid furnizorul…",
  compareQuotes: "Compar ofertele…",
  getDealNeed: "Deschid piesele și cererile…",
  getProviderSearch: "Mă uit la căutarea de furnizori…",
  getSiteSearch: "Mă uit la ce s-a găsit pe site-uri…",
  getProviderCatalog: "Deschid catalogul furnizorului…",
  getSupplierReplies: "Citesc emailurile furnizorilor…",
  getOffer: "Deschid oferta…",
  offerPdf: "Pregătesc PDF-ul ofertei…",
  findOfferProduct: "Caut în produse…",
  getFollowUps: "Mă uit la follow-up-uri…",
  getDealOrders: "Deschid comenzile…",
  listDeliveries: "Mă uit la livrări…",
  getDealHistory: "Mă uit în istoria oportunității…",
  getKpis: "Calculez cifrele zilei…",
  getNotifications: "Mă uit la notificări…",
  getClaudeSpend: "Mă uit la cheltuiala Claude…",
  readChatFile: "Citesc fișierul…",
  matchProvidersForDeal: "Caut în lista de furnizori…",
  getWebSearchResults: "Mă uit la furnizorii găsiți pe web…",
  getClarifications: "Mă uit la detaliile cerute de furnizori…",
  askItemScope: "Pregătesc alegerea…",
  getSiteProducts: "Mă uit la produsele de pe site…",
  getOfferProgress: "Mă uit unde e fiecare furnizor…",
  getRequestsInProgress: "Mă uit la cererile în lucru…",
  getQuotes: "Deschid prețurile primite…",
  getDeliveryStatus: "Mă uit la livrare…",
  listFutureTasks: "Mă uit în Viitoare…",
  listOrders: "Mă uit la comenzi…",
  getStageOptions: "Mă uit la etapele posibile…",
  getWorkflowGuide: "Mă uit la regulile de lucru…",
  listClients: "Caut în clienți…",
  getClient: "Deschid clientul…",
  getBatches: "Mă uit la listele de cereri…",
  getEmailTemplates: "Deschid șabloanele…",
  getSettings: "Deschid setările…",
  getBrokenCategories: "Caut categorii stricate…",
  listChats: "Mă uit în conversații…",
  openForm: "Deschid formularul…",
  openView: "Deschid…",
  getLeadHandoffs: "Mă uit la leadurile primite…",
  getLeadHandoff: "Deschid lead-ul primit…",
  acceptHandoff: "Pregătesc acceptarea…",
  ...PROSPECT_RUNNING,
};

/** What a call is doing, in the status line: the server's words for this input (protocol.ts), else the tool's. */
export function stepText(part: ToolPartState): string {
  return part.label ?? RUNNING[part.name] ?? (WRITES.has(part.name) ? "Fac modificarea…" : "Lucrez…");
}

/** The step the answer is on: its newest call, while nothing came after it. Text after it means the steps are over. */
function currentStep(parts: readonly Part[]): ToolPartState | null {
  const last = parts.at(-1);
  if (last?.type !== "tool") return null;
  return last.state === "running" || last.state === "done" || last.state === "error" ? last : null;
}

type Shown = { text: string; key: number };
/** How long a step's text takes to fade; the same as duration-150 below. */
const FADE_MS = 150;

/**
 * One line while the answer works: the current step's text. Each new step
 * crossfades over the last one, and the line fades out when the text starts or
 * the answer ends, so the steps leave nothing behind (instant with reduced motion).
 * `parts`: the answer being written.
 */
export function StepLine({ parts, busy, className }: { parts: readonly Part[]; busy: boolean; className?: string }) {
  const step = busy ? currentStep(parts) : null;
  const text = step ? stepText(step) : null;
  const [now, setNow] = useState<Shown | null>(() => (text ? { text, key: 0 } : null));
  const [leaving, setLeaving] = useState<Shown[]>([]);
  // A new step: the old text goes to `leaving` and fades, the new one fades in over it.
  if ((now?.text ?? null) !== text) {
    if (now) setLeaving([...leaving.filter((l) => l.key !== now.key), now]);
    setNow(text ? { text, key: (now?.key ?? 0) + 1 } : null);
  }
  useEffect(() => {
    if (!leaving.length) return;
    const t = setTimeout(() => setLeaving([]), FADE_MS + 50);
    return () => clearTimeout(t);
  }, [leaving]);

  const items = [...leaving.filter((l) => l.key !== now?.key).map((l) => ({ ...l, gone: true })), ...(now ? [{ ...now, gone: false }] : [])];
  if (!items.length) return null;
  return (
    <div role="status" className={cn("grid text-xs text-[var(--color-ink-500)]", className)}>
      {/* One list, by key: the line that goes keeps its node, so its opacity can fade. */}
      {items.map((i) => (
        <p
          key={i.key}
          aria-hidden={i.gone || undefined}
          className={cn(
            "flex items-center gap-2 [grid-area:1/1] transition-opacity duration-150 ease-out motion-reduce:transition-none",
            i.gone ? "opacity-0" : "opacity-100 starting:opacity-0",
          )}
        >
          <Loader2 className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
          {i.text}
        </p>
      ))}
    </div>
  );
}

/** Write tools: once done they show a short line, then the card in `show`, when the result has one. */
const WRITES = new Set([
  "createTodo", "updateTodo", "deleteTodo", 
  "createProvider", "updateProvider", "processNeed",
  // needs and requests
  "saveNeedItems", "proposeRequests", "addSupplierToRequests", "prepareRequests", "updateRequest", "removeRequest", "sendRequests", "recordRequestDone", "remindSupplier",
  // finding suppliers
  "findProvidersOnWeb", "findProvidersForAllItems", "cancelProviderSearch", "addFoundSupplier", "searchSupplierSites", "setProviderActive", "rateProvider", "readProviderCatalog",
  // quotes and offers
  "reviewQuote", "readPastedQuote", "readQuoteFile", "saveChatFileToOffer", "markQuotesReceived", "buildOffer", "writeOffer", "updateOffer", "writeOfferText", "formatOffer", "saveOfferFormat", "restoreOffer", "newOfferVersion", "discardOffer", "setOfferProduct",
  // client follow-up
  "updateFollowUpDraft", "sendClientEmail", "recordClientDecision", "recordClientContact", "setRecontactDate",
  // orders and everyday
  "prepareOrders", "updateOrderDraft", "sendOrder", "recordShipment", "recordClientDelivery", "resolveOrderChange", "markNotificationsRead",
  // one piece on a supplier's site, and the details loop
  "searchSupplierSite", "pickSiteProduct", "settleSitePiece", "setItemScope", "answerNeedDetails", "editNeedDetails", "waiveNeedDetails", "answerClarifyQuestion", "prepareOfferRequest",
  "updateClarifyQuestions", "sendClarifyQuestions", "updateClarifyAnswers", "sendClarifyAnswers", "skipClarification",
  // stages, clients, settings
  "moveDealStage", "runStageTransition", "saveClient", "updateSettings", "saveSignature", "refreshExchangeRate",
  // emails, orders and prices
  "sendEmail", "recordOfferSent", "recordOrderEvent", "recordOutsideStep", "openSupplierOrderSite", "recordQuote",
  // suppliers, and one request to many of them
  "setProductLink", "addRequestEmail", "setSupplierVat", "searchNewSuppliers", "fixSupplierCategories",
  "createBatch", "updateBatch", "updateBatchEmail", "sendBatch", "removeBatch", "saveEmailTemplate",
  // lead-discovery
  "acceptHandoff", "declineHandoff", "linkDealToSdsLead", "unlinkDealFromSdsLead",
  // prospecting (lead-discovery): every write tool has a step name
  ...Object.keys(PROSPECT_STEPS),
]);

/** Tool name → its card: a shape check, then the card. A result that fails the check goes to AutoCard. */
const CARDS: Record<string, { is: (d: unknown) => boolean; render: (d: never) => ReactNode }> = {
  getToday: { is: isToday, render: (d: TodayData) => <TodayCard data={d} /> },
  readChatFile: { is: isChatFile, render: (d: ChatFileData) => <ChatFileCard data={d} /> },
  listTodos: { is: isRange, render: (d: RangeData) => <RangeCard data={d} /> },
  findDeals: { is: isDealList, render: (d: { total: number; deals: DealCardData[] }) => <DealsCard data={d} /> },
  getDeal: { is: isDeal, render: (d: DealDetail) => <DealSummary d={d} /> },
  searchLeads: { is: isLeadList, render: (d: { leads: Lead[]; more: boolean }) => <LeadsCard data={d} /> },
  getLead: { is: isLead, render: (d: Lead) => <LeadCard l={d} /> },
  findProviders: { is: isProviderList, render: (d: { providers: ProviderListRow[] }) => <ProvidersCard data={d} /> },
  getProvider: { is: isProviderDetail, render: (d: ProviderDetail) => <ProviderCard p={d} /> },
  compareQuotes: { is: isCompare, render: (d: CompareData) => <CompareCard data={d} /> },
  getDealNeed: { is: isDealNeed, render: (d: DealNeed) => <NeedCard data={d} /> },
  getProviderSearch: {
    is: (d) => isDealSearch(d) || isItemSearch(d),
    render: (d: DealSearchView | ItemSearchView) => (isItemSearch(d) ? <ItemSearchCard data={d} /> : <DealSearchCard data={d as DealSearchView} />),
  },
  getDealOrders: { is: isDealOrders, render: (d: DealOrders) => <DealOrdersCard data={d} /> },
  listDeliveries: { is: isDeliveries, render: (d: { rows: DeliveryRow[] }) => <DeliveriesCard data={d} /> },
  getKpis: { is: isKpis, render: (d: { tiles: KpiTile[] }) => <KpisCard data={d} /> },
  getNotifications: { is: isNotifications, render: (d: { unread: number; notifications: NotificationView[] }) => <NotificationsCard data={d} /> },
  getDealHistory: { is: isHistory, render: (d: HistoryData) => <HistoryCard data={d} /> },
  getRequestsInProgress: { is: isRequests, render: (d: RequestsData) => <RequestsCard data={d} /> },
  getOfferProgress: { is: isOfferProgress, render: (d: OfferProgressData) => <OfferProgressCard data={d} /> },
  matchProvidersForDeal: { is: isMatch, render: (d: MatchData) => <ProviderMatchCard data={d} /> },
  getWebSearchResults: { is: isWebResults, render: (d: WebResultsData) => <WebFindsCard data={d} /> },
  getClarifications: { is: isClarify, render: (d: ClarifyData) => <ClarifyCard data={d} /> },
  askItemScope: { is: isItemScope, render: (d: ItemScopeData) => <ItemScopeCard data={d} /> },
  openView: {
    is: (d) => !!d && typeof d === "object" && typeof (d as { title?: unknown }).title === "string" && /^\/(?!\/)/.test(String((d as { href?: unknown }).href)),
    render: (d: { title: string; href: string }) => (
      <AppLink path={d.href} className="text-sm font-medium text-[var(--color-brand-700)] hover:underline">
        Deschide: {d.title}
      </AppLink>
    ),
  },
  getSiteProducts: { is: isSiteProducts, render: (d: SiteProductsData) => <SiteProductsCard data={d} /> },
};

/** Tools that change something: for the check that every write tool is listed. */
export const WRITE_TOOLS: ReadonlySet<string> = WRITES;

/** Tools that have a card (for tool_display.ts checks). */
export const CARD_TOOLS = Object.keys(CARDS);

/** Whether a result gets its own card (not AutoCard). */
export function hasCard(name: string, data: unknown): boolean {
  return !!CARDS[name]?.is(data);
}

/** Tool name → card. Anything unknown, or a shape that changed, goes to AutoCard. */
function cardFor(name: string, data: unknown): ReactNode {
  const c = CARDS[name];
  return c && c.is(data) ? c.render(data as never) : <AutoCard name={name} data={data} />;
}

/**
 * A part that is only a status line (working, done, failed, cancelled), not a
 * card: a history of cards shows these as small rows.
 */
export function isStatusPart(part: ToolPartState): boolean {
  if (part.state === "running" || part.state === "error" || part.state === "declined") return true;
  return part.state === "done" && WRITES.has(part.name) && !shownOf(part);
}

/** What an approved change made, as the read tool that shows it (apps/web/src/lib/ai/show.ts). */
export function shownOf(part: ToolPartState): { tool: string; data: unknown } | null {
  if (part.state !== "done" || !WRITES.has(part.name) || !part.data || typeof part.data !== "object") return null;
  const show = (part.data as { show?: unknown }).show;
  if (!show || typeof show !== "object") return null;
  const { tool, data } = show as { tool?: unknown; data?: unknown };
  return typeof tool === "string" && !WRITES.has(tool) ? { tool, data } : null;
}

/** `compact`: "Făcut." and errors as a plain line, without the coloured band (the card history). */
export function ToolPart(props: { part: ToolPartState; /** Opens the confirmations' popup. */ onReview?: () => void; disabled?: boolean; compact?: boolean }) {
  const shown = shownOf(props.part);
  if (!shown) return <PartView {...props} />;
  return (
    <div className="flex flex-col gap-2">
      <PartView {...props} compact />
      <CardBoundary name={shown.tool} data={shown.data}>
        <HostCard name={shown.tool} data={shown.data} />
      </CardBoundary>
    </div>
  );
}

/** What a lookup read, in the words of its row. */
const LOOKED_AT: Record<string, string> = {
  getWebSearchResults: "furnizorii găsiți pe web",
  getProviderSearch: "căutarea de furnizori pe web",
  matchProvidersForDeal: "furnizorii din listă",
  findProviders: "lista de furnizori",
  getProvider: "datele furnizorului",
  getDealNeed: "piesele și cererile",
  getQuotes: "prețurile primite",
  compareQuotes: "comparația prețurilor",
  getSiteProducts: "produsele de pe site",
  getClarifications: "detaliile cerute de furnizori",
  getOfferProgress: "unde e fiecare furnizor",
  getDealOrders: "comenzile",
  getDeal: "oportunitatea",
  findDeals: "oportunitățile",
  getOffer: "oferta",
  getFollowUps: "follow-up-urile",
};

/** A read the assistant made on the way: one line, the card behind it on a click. */
export function LookupRow({ part }: { part: ToolPartState }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group/row" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 text-xs text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)] [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 shrink-0 transition-transform group-open/row:rotate-90 motion-reduce:transition-none" aria-hidden />
        Am verificat {LOOKED_AT[part.name] ?? "datele"}
      </summary>
      {/* Live cards load only when opened. */}
      {open && <div className="pt-1 pb-2"><PartView part={part} /></div>}
    </details>
  );
}

function PartView({ part, onReview, disabled, compact }: { part: ToolPartState; onReview?: () => void; disabled?: boolean; compact?: boolean }) {
  if (part.state === "confirm" || part.state === "chosen") return <WaitingLine part={part} onReview={onReview} disabled={disabled} />;
  if (part.state === "declined") {
    return (
      <p className="flex items-center gap-2 text-xs text-[var(--color-ink-500)]">
        <X className="size-3.5 shrink-0" aria-hidden />
        {part.summary ? `Anulat: ${part.summary}` : "Anulat."}
      </p>
    );
  }
  if (part.state === "running") {
    return (
      <p className="flex items-center gap-2 text-xs text-[var(--color-ink-500)]" role="status">
        <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
        {stepText(part)}
      </p>
    );
  }
  if (part.state === "error") {
    return (
      <p className={`flex items-start gap-2 text-xs text-[var(--color-danger)] ${compact ? "" : "rounded-[var(--radius-md)] bg-[var(--color-danger-tint)] px-3 py-2"}`}>
        <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {part.summary ? `${part.summary}: ` : ""}
        {part.error ?? "Nu a mers."}
      </p>
    );
  }
  const step = WRITES.has(part.name) ? stepOf(part) : null;
  if (step?.mark === "problem") {
    return (
      <p className={`flex items-start gap-2 text-xs text-[var(--color-ink-900)] ${compact ? "" : "rounded-[var(--radius-md)] bg-[var(--color-warn-tint)] px-3 py-2"}`}>
        <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-[var(--color-warn)]" aria-hidden />
        {step.text}: {step.note}
      </p>
    );
  }
  if (step) return <DoneLine part={part} text={step.text} note={step.note} compact={compact} />;
  return (
    <CardBoundary name={part.name} data={part.data}>
      <HostCard name={part.name} data={part.data} />
    </CardBoundary>
  );
}

/** "Făcut: …", with "Anulează" when the host can undo it (CardActions.undo: the stars). */
function DoneLine({ part, text, note, compact }: { part: ToolPartState; text: string; note: string | null; compact?: boolean }) {
  const { undo } = useContext(CardActionsContext);
  const run = part.state === "done" ? undo?.(part.name, part.data) ?? null : null;
  const [undone, setUndone] = useState<"busy" | "done" | "failed" | null>(null);
  const onUndo = async () => {
    if (!run) return;
    setUndone("busy");
    try {
      await run();
      setUndone("done");
    } catch {
      setUndone("failed");
    }
  };
  return (
    <p className={`flex flex-wrap items-center gap-2 text-xs text-[var(--color-ok)] ${compact ? "" : "rounded-[var(--radius-md)] bg-[var(--color-ok-tint)] px-3 py-2"}`}>
      <Check className="size-3.5 shrink-0" aria-hidden />
      Făcut: {text}
      {note && <span className="text-[var(--color-ink-500)]">· {note}</span>}
      {run && undone !== "done" && (
        <button type="button" disabled={undone === "busy"} onClick={() => void onUndo()}
          className="ml-auto min-h-8 rounded-[var(--radius-sm)] px-2 font-medium text-[var(--color-brand-700)] hover:underline disabled:opacity-50">
          {undone === "failed" ? "Nu a mers. Încearcă din nou" : "Anulează"}
        </button>
      )}
      {undone === "done" && <span className="ml-auto text-[var(--color-ink-500)]" role="status">Anulat.</span>}
    </p>
  );
}

/** A write waiting for the user: one line. The question itself is the popup (confirm-popup.tsx). */
function WaitingLine({ part, onReview, disabled }: { part: ToolPartState; onReview?: () => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-warn)] bg-[var(--color-warn-tint)] px-3 py-2">
      <p className="min-w-0 flex-1 text-xs break-words text-[var(--color-ink-900)]">
        <span className="font-medium">Așteaptă confirmarea:</span> {part.summary ?? part.name}
      </p>
      {onReview && (
        <Button size="sm" variant="secondary" disabled={disabled} onClick={onReview}>
          Vezi
        </Button>
      )}
    </div>
  );
}

/** How many changes wait for an answer, always in view; "Vezi" opens the popup. */
export function WaitingBar({ count, onReview, disabled, className }: { count: number; onReview: () => void; disabled?: boolean; className?: string }) {
  if (!count) return null;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-warn)] bg-[var(--color-warn-tint)] px-3 py-2 ${className ?? ""}`}>
      <p className="text-xs font-medium text-[var(--color-ink-700)]">{count === 1 ? "O modificare așteaptă confirmarea" : `${count} modificări așteaptă confirmarea`}</p>
      <Button size="sm" disabled={disabled} onClick={onReview}>
        Vezi
      </Button>
    </div>
  );
}

/** Anything without its own card. */
export function AutoCard({ name, data }: { name: string; data: unknown }) {
  return <ResultCard name={name} data={data} />;
}

/** The host's panel or wrapper for a result (CardActions.render), around the card this package has for it. */
function HostCard({ name, data }: { name: string; data: unknown }) {
  const { render } = useContext(CardActionsContext);
  const card = cardFor(name, data);
  return <>{render ? render(name, data, card) : card}</>;
}

/** A card that throws falls back to AutoCard instead of taking the chat down. */
class CardBoundary extends Component<{ name: string; data: unknown; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <AutoCard name={this.props.name} data={this.props.data} /> : this.props.children;
  }
}
