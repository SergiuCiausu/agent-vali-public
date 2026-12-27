/** One offer request in the lists (convex/requests.ts). Any channel, from the app or sent by hand. */
export type RequestGroup = "send" | "you" | "late" | "waiting" | "manual" | "done";

export type RequestRow = {
  id: string;
  source: "app" | "manual";
  group: RequestGroup;
  supplier: string | null;
  dealId: string;
  deal: string;
  client: string | null;
  pieces: string[];
  stateText: string;
  channelText: string | null;
  to: string | null;
  sentText: string | null;
  deadlineText: string | null;
  subject: string | null;
  text: string | null;
  editable: boolean;
};

/** getRequestsInProgress */
export type RequestsData = { scope: "all" | "chat"; total: number; counts: Partial<Record<RequestGroup, number>>; rows: RequestRow[] };

const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
export const isRequests = (v: unknown): v is RequestsData =>
  obj(v) && typeof v.total === "number" && Array.isArray(v.rows) && v.rows.every((r) => obj(r) && typeof r.dealId === "string" && typeof r.group === "string" && typeof r.stateText === "string" && Array.isArray(r.pieces));
