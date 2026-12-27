/**
 * How an assistant answer shows (docs/voice-kpis-plan.md §2).
 *
 * card:      the card is the answer. The model writes one short line (read
 *            aloud on the voice page) and the UI hides it visually.
 * card+text: card plus a short written answer.
 *
 * Only read tools are labelled; writes and confirm cards always show their
 * text. A tool is `card` only once it has a real card in @agent-vali/ai-ui
 * (tool-part.tsx cardFor); tools still on the generic AutoCard stay
 * `card+text` until they get one.
 */

export type ToolDisplay = "card" | "card+text";

export const TOOL_DISPLAY = {
  getToday: "card",
  listTodos: "card",
  findDeals: "card",
  searchLeads: "card",
  getLead: "card",
  // A choice with its buttons: the card is the question.
  askItemScope: "card",
  // Supplier lists: the card lists them and carries the buttons (add, preview).
  matchProvidersForDeal: "card",
  getWebSearchResults: "card",
  // The rules of a stage: the answer is the text.
  getWorkflowGuide: "card+text",
  // Real card, but the useful part is what comes next for the deal.
  getDeal: "card+text",
  getQuotes: "card+text",
  compareQuotes: "card+text",
  getDeliveryStatus: "card+text",
  findProviders: "card+text",
  getProvider: "card+text",
  // Own card, and the card says it all.
  getKpis: "card",
  getNotifications: "card",
  listDeliveries: "card",
  getRequestsInProgress: "card",
  // Own card, plus what to do next.
  getDealNeed: "card+text",
  getOfferProgress: "card+text",
  getClarifications: "card+text",
  getProviderSearch: "card+text",
  getDealOrders: "card+text",
  getDealHistory: "card+text",
  // The app's live panel in the web chat, a plain list in the extension.
  getSiteProducts: "card+text",
  getSiteSearch: "card+text",
  getProviderCatalog: "card+text",
  getSupplierReplies: "card+text",
  getOffer: "card+text",
  offerPdf: "card+text",
  findOfferProduct: "card+text",
  getFollowUps: "card+text",
  getClaudeSpend: "card+text",
  // What the model says about the file is the answer.
  readChatFile: "card+text",
  listFutureTasks: "card+text",
  listOrders: "card+text",
  getStageOptions: "card+text",
  listClients: "card+text",
  getClient: "card+text",
  getBatches: "card+text",
  getEmailTemplates: "card+text",
  getSettings: "card+text",
  getBrokenCategories: "card+text",
  listChats: "card+text",
  openForm: "card+text",
  openView: "card+text",
  // lead-discovery (docs/lead-discovery-bridge-plan.md §7): the plain list; what matters is what to do with it.
  getLeadHandoffs: "card+text",
  getLeadHandoff: "card+text",
  // Prospecting (lead-discovery, docs/commander-plan.md step 6): its cards are the web app's (prospect-cards.tsx), not this package's, so card+text.
  search_leads: "card+text",
  list_lead_filters: "card+text",
  resolve_lead: "card+text",
  get_lead: "card+text",
  get_financials: "card+text",
  get_icp_score: "card+text",
  get_company_summary: "card+text",
  get_competitors: "card+text",
  search_contacts: "card+text",
  get_contact: "card+text",
  pipeline_overview: "card+text",
  get_deal: "card+text",
  list_overdue: "card+text",
  outreach_today: "card+text",
  outreach_status: "card+text",
  list_replies: "card+text",
  calendar_range: "card+text",
  meetings_for_lead: "card+text",
  list_runs: "card+text",
  get_discovery_run: "card+text",
  spend_today: "card+text",
  list_needs_library: "card+text",
  get_job_postings: "card+text",
  get_contact_research: "card+text",
  my_notifications: "card+text",
  list_queue: "card+text",
  list_filter_templates: "card+text",
  get_filter_template: "card+text",
  preview_template_discovery: "card+text",
  get_seap_records: "card+text",
  get_equipment: "card+text",
  list_drafts: "card+text",
  list_scheduled_sends: "card+text",
  calendar_proposals: "card+text",
  audit_slots: "card+text",
  list_offers: "card+text",
  list_automations: "card+text",
  list_experiments: "card+text",
  list_unknown_sends: "card+text",
  list_emails: "card+text",
  get_email: "card+text",
  contact_duplicates: "card+text",
  weekly_report: "card+text",
  list_lead_lists: "card+text",
  get_lead_list: "card+text",
  open_import: "card+text",
  get_import: "card+text",
  check_company_in_vali: "card+text",
  check_companies_in_vali: "card+text",
} as const satisfies Record<string, ToolDisplay>;

export const CARD_ONLY_TOOLS = Object.keys(TOOL_DISPLAY).filter((n) => TOOL_DISPLAY[n as keyof typeof TOOL_DISPLAY] === "card");

export function toolDisplay(name: string): ToolDisplay {
  return (TOOL_DISPLAY as Record<string, ToolDisplay>)[name] ?? "card+text";
}

/** One tool call of an answer, as the UI sees it. `carded`: it rendered a real card, not AutoCard. */
export type ToolSeen = {
  name: string;
  state: "running" | "done" | "error" | "confirm" | "chosen" | "declined";
  carded: boolean;
};

/**
 * Card-only when every tool of the answer is labelled `card` and showed a real
 * card. No tools, a failure, a fallback card, a write or a `card+text` tool
 * anywhere: the text shows. Tools still running don't decide yet, so text
 * streamed before the first result stays visible.
 */
export function answerDisplay(tools: readonly ToolSeen[]): ToolDisplay {
  let carded = false;
  for (const t of tools) {
    if (toolDisplay(t.name) !== "card") return "card+text";
    if (t.state === "running") continue;
    if (t.state !== "done" || !t.carded) return "card+text";
    carded = true;
  }
  return carded ? "card" : "card+text";
}
