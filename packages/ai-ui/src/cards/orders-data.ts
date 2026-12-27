/**
 * Shapes of the order and everyday tools (apps/web/src/lib/ai/tools/orders.ts,
 * everyday.ts). Structural copies; a changed shape goes to AutoCard.
 */

export type OrderLineView = { id: string; description: string; qtyText: string; totalText: string | null; deliveredText: string | null };

export type OrderView = {
  id: string;
  supplier: string;
  channelText: string;
  status: string;
  statusText: string;
  late: boolean;
  orderNo: string | null;
  totalText: string | null;
  promisedText: string | null;
  carrier: string | null;
  trackingNo: string | null;
  lines: OrderLineView[];
  proposal: { label: string } | null;
  difference: { status: string } | null;
};

export type DealOrders = { dealId: string; stage: string; canPrepare: boolean; orders: OrderView[]; /** Orders shown first. */ focus?: string[] };

export type DeliveryRow = {
  dealId: string;
  name: string;
  client: string | null;
  orders: number;
  delivered: number;
  late: number;
  lastText: string | null;
  marginText: string | null;
  marginNegative: boolean;
};

export type KpiTile = { key: string; value: string | number; label: string; note: string | null; alert: boolean };

export type NotificationView = { id: string; kind: string; title: string; body: string | null; dealId: string | null; atText: string; read: boolean };

export type HistoryData = { dealId: string; events: Array<{ text: string; who: string | null; atText: string }>; more: boolean };

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export const isDealOrders = (v: unknown): v is DealOrders =>
  obj(v) && Array.isArray(v.orders) && v.orders.every((o) => obj(o) && typeof o.supplier === "string" && typeof o.statusText === "string" && Array.isArray(o.lines));
export const isDeliveries = (v: unknown): v is { rows: DeliveryRow[] } =>
  obj(v) && Array.isArray(v.rows) && v.rows.every((r) => obj(r) && typeof r.dealId === "string" && typeof r.orders === "number");
export const isKpis = (v: unknown): v is { tiles: KpiTile[] } => obj(v) && Array.isArray(v.tiles) && v.tiles.every((t) => obj(t) && typeof t.label === "string");
export const isNotifications = (v: unknown): v is { unread: number; notifications: NotificationView[] } =>
  obj(v) && typeof v.unread === "number" && Array.isArray(v.notifications);
export const isHistory = (v: unknown): v is HistoryData => obj(v) && typeof v.dealId === "string" && Array.isArray(v.events);
