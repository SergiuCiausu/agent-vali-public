import { useContext } from "react";
import { Button } from "@agent-vali/ui";
import { CardFrame } from "./cards";
import { CardActionsContext } from "./actions";

/** askItemScope: whole equipment or only the listed products (docs/item-scope-plan.md). */
export type ItemScopeData = {
  dealId: string;
  needItemIds: string[];
  name: string;
  why: string | null;
  products: string[];
  options: Array<{ scope: string; label: string; detail: string; ask: string; now: boolean }>;
  /** False once a request has left: the items can't change. */
  canAct: boolean;
};

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export const isItemScope = (v: unknown): v is ItemScopeData =>
  obj(v) &&
  typeof v.dealId === "string" &&
  typeof v.name === "string" &&
  Array.isArray(v.needItemIds) &&
  Array.isArray(v.products) &&
  Array.isArray(v.options) &&
  v.options.every((o) => obj(o) && typeof o.label === "string" && typeof o.ask === "string");

/** The card holds no state: a button sends the answer as a message, and the assistant applies it after "Confirmă". */
export function ItemScopeCard({ data }: { data: ItemScopeData }) {
  const { ask, asking } = useContext(CardActionsContext);
  return (
    <CardFrame title="Echipament întreg sau doar produsele?" meta={data.name}>
      <div className="flex flex-col gap-2 px-3 py-2">
        {data.why && <p className="text-xs text-[var(--color-ink-700)]">{data.why}</p>}
        {data.products.length > 0 && (
          <ul className="list-disc pl-4 text-xs text-[var(--color-ink-900)]">
            {data.products.slice(0, 30).map((p, k) => (
              <li key={k} className="break-words">{p}</li>
            ))}
          </ul>
        )}
        {!data.canAct && <p className="text-xs text-[var(--color-ink-500)]">Cererile au plecat deja: pozițiile nu se mai schimbă.</p>}
      </div>
      <ul className="flex flex-col border-t border-[var(--color-ink-100)]">
        {data.options.map((o) => (
          <li key={o.scope} className="flex flex-col gap-1.5 border-b border-[var(--color-ink-100)] px-3 py-2 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
            <span className="min-w-0">
              <span className="text-sm font-medium text-[var(--color-ink-900)]">{o.label}</span>
              {o.now && <span className="ml-2 text-[11px] text-[var(--color-ink-500)]">așa e acum</span>}
              <span className="block text-xs text-[var(--color-ink-700)]">{o.detail}</span>
            </span>
            {ask && data.canAct && (
              <Button
                size="sm"
                variant={o.scope === "ask_client" ? "ghost" : "secondary"}
                className="h-8 shrink-0 self-start px-2.5 text-xs sm:self-center"
                disabled={asking}
                onClick={() => ask(o.ask, { dealId: data.dealId, needItemIds: data.needItemIds })}
              >
                Alege
              </Button>
            )}
          </li>
        ))}
      </ul>
    </CardFrame>
  );
}
