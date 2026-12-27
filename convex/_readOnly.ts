/**
 * Read-only mode for the cutover to agent-vali (docs/commander-plan.md §7.1).
 *
 *   npx convex env set READ_ONLY 1   (add --prod for production)
 *
 * Every Convex file imports its function builders from here instead of
 * ./_generated/server. With READ_ONLY=1:
 *  - public mutations and actions refuse with READ_ONLY_MESSAGE;
 *  - internal mutations and actions (crons, scheduled jobs: CRM sync, Gmail,
 *    follow-ups, reminders, the bridge outbox) do nothing and return null, so
 *    nothing is sent twice while the data moves;
 *  - HTTP endpoints (webhooks, Gmail push, the bridge) answer 503;
 *  - queries keep working.
 * Unset (or anything but "1") turns it off.
 */
import { ConvexError } from "convex/values";
import {
  action as baseAction,
  httpAction as baseHttpAction,
  internalAction as baseInternalAction,
  internalMutation as baseInternalMutation,
  mutation as baseMutation,
} from "./_generated/server";

export * from "./_generated/server";

export const READ_ONLY_MESSAGE = "Aplicația e doar în citire: s-a mutat în agent-vali.";

export const isReadOnly = (): boolean => process.env.READ_ONLY?.trim() === "1";

/** Where the new app is (env COMMANDER_URL), for the banner. */
export const commanderUrl = (): string | null => process.env.COMMANDER_URL?.trim() || null;

type AnyHandler = (ctx: unknown, ...rest: unknown[]) => unknown;
type AnyDef = AnyHandler | { handler: AnyHandler; [k: string]: unknown };

function guarded(def: AnyDef, blocked: () => unknown): AnyDef {
  const d = typeof def === "function" ? { handler: def } : def;
  const handler = d.handler;
  return { ...d, handler: (ctx: unknown, ...rest: unknown[]) => (isReadOnly() ? blocked() : handler(ctx, ...rest)) };
}

const refuse = (): never => {
  throw new ConvexError(READ_ONLY_MESSAGE);
};
const skip = (): null => {
  console.log("READ_ONLY=1: skipped");
  return null;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
export const mutation = ((def: AnyDef) => baseMutation(guarded(def, refuse) as any)) as typeof baseMutation;
export const action = ((def: AnyDef) => baseAction(guarded(def, refuse) as any)) as typeof baseAction;
export const internalMutation = ((def: AnyDef) => baseInternalMutation(guarded(def, skip) as any)) as typeof baseInternalMutation;
export const internalAction = ((def: AnyDef) => baseInternalAction(guarded(def, skip) as any)) as typeof baseInternalAction;
export const httpAction = ((handler: AnyHandler) =>
  baseHttpAction(((ctx: unknown, req: unknown) =>
    isReadOnly() ? new Response(READ_ONLY_MESSAGE, { status: 503 }) : handler(ctx, req)) as any)) as typeof baseHttpAction;
/* eslint-enable @typescript-eslint/no-explicit-any */
