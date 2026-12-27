import { useContext, type ReactNode } from "react";
import { Eye } from "lucide-react";
import { Button } from "@agent-vali/ui";
import { CardActionsContext } from "./actions";

/** Buttons several cards about an opportunity share. */

export function PreviewButton({ dealId, label = "Previzualizează" }: { dealId: string; label?: string }) {
  const { preview } = useContext(CardActionsContext);
  if (!preview) return null;
  return (
    <Button size="sm" variant="secondary" className="h-8 px-2.5 text-xs" onClick={() => preview(dealId)}>
      <Eye className="size-3.5" aria-hidden />
      {label}
    </Button>
  );
}

/** The host's preview when it has one (the web app's chat), else the fallback (a link to the deal page). */
export function DealAction({ dealId, children }: { dealId: string; children: ReactNode }) {
  const { preview } = useContext(CardActionsContext);
  return preview ? <PreviewButton dealId={dealId} /> : <>{children}</>;
}

/** Under a card narrowed to some pieces: the rest, in place. */
export function ShowAll({ all, total, of = "ale oportunității", onClick, disabled }: { all: boolean; total: number; of?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <div className="border-t border-[var(--color-ink-100)] px-3 py-1">
      <button type="button" disabled={disabled} onClick={onClick} className="min-h-8 text-xs font-medium text-[var(--color-brand-700)] hover:underline disabled:opacity-50">
        {all ? "Doar ce ai cerut" : `Vezi toate piesele ${of} (${total})`}
      </button>
    </div>
  );
}
