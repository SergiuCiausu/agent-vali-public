import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { Button, cn, PopupDialog } from "@agent-vali/ui";
import { useI18n } from "../../i18n";
import { ALL_STAGES, LOST_STAGE, moveDeal, STAGE_LABEL, stagePosition, type Deal, type Stage } from "../../data/deals";
import { area, label } from "./kit";

/** The usual next steps from each stage; anything else is a move by hand. */
const USUAL: Readonly<Record<Stage, readonly Stage[]>> = {
  "Nevoi identificate": ["Cere ofertă furnizor"],
  "Cere ofertă furnizor": ["Ofertă furnizor primită"],
  "Ofertă furnizor primită": ["Ofertă trimisă"],
  "Ofertă trimisă": ["Follow-Up", "Comandă confirmată", LOST_STAGE],
  "Follow-Up": ["Comandă confirmată", LOST_STAGE],
  "Comandă confirmată": ["Comandă furnizor"],
  "Comandă furnizor": ["Recepționat furnizor"],
  "Recepționat furnizor": ["Livrat"],
  Livrat: ["Plătit integral"],
  "Plătit integral": [],
  [LOST_STAGE]: [],
};

export const isUsualMove = (from: Stage, to: Stage) => USUAL[from].includes(to);

/** "Mută în…": any stage. The usual next steps go straight through; the others are marked as by hand. */
export function MoveDialog({ deal, initialTo, onClose }: { deal: Deal; initialTo?: Stage; onClose: () => void }) {
  const { t } = useI18n();
  const [to, setTo] = useState<Stage | null>(initialTo ?? null);
  const [note, setNote] = useState("");
  const others = ALL_STAGES.filter((s) => s !== deal.stage);
  const usual = others.filter((s) => USUAL[deal.stage].includes(s));
  const manual = others.filter((s) => !USUAL[deal.stage].includes(s));
  return (
    <PopupDialog
      title={t({ en: "Move the opportunity", ro: "Mută oportunitatea" })}
      onClose={onClose}
      wide
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t({ en: "Cancel", ro: "Renunță" })}
          </Button>
          <Button
            size="sm"
            disabled={!to}
            onClick={() => {
              if (to) moveDeal(deal.id, to);
              onClose();
            }}
          >
            <ArrowRightLeft className="size-4" aria-hidden />
            {to ? t({ en: `Move to “${STAGE_LABEL[to].en}”`, ro: `Mută în „${to}”` }) : t({ en: "Pick a stage", ro: "Alege o etapă" })}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {usual.length > 0 && <StageGroup title={t({ en: "The usual steps", ro: "Pașii obișnuiți" })} stages={usual} value={to} onPick={setTo} />}
        <StageGroup title={t({ en: "Other stages (by hand)", ro: "Alte etape (de mână)" })} stages={manual} value={to} onPick={setTo} />
        {to && !USUAL[deal.stage].includes(to) && (
          <p className="rounded-[var(--radius-md)] bg-[var(--color-warn-tint)] px-3 py-2 text-sm text-[var(--color-ink-900)]">
            {t({ en: "Not one of the usual steps: the steps in between are skipped.", ro: "Nu e un pas obișnuit: pașii dintre ele se sar." })}
          </p>
        )}
        <label className="flex flex-col gap-1">
          <span className={label}>{t({ en: "Note (optional)", ro: "Notă (opțional)" })}</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className={area} placeholder={t({ en: "Goes into the history", ro: "Ajunge în istoric" })} />
        </label>
      </div>
    </PopupDialog>
  );
}

function StageGroup({ title, stages, value, onPick }: { title: string; stages: Stage[]; value: Stage | null; onPick: (s: Stage) => void }) {
  const { t } = useI18n();
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-semibold text-[var(--color-ink-900)]">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {stages.map((s) => {
          const p = stagePosition(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={value === s}
              onClick={() => onPick(s)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 text-sm transition-colors",
                value === s
                  ? "border-[var(--color-brand-500)] bg-[var(--color-brand-50)] font-medium text-[var(--color-brand-700)]"
                  : "border-[var(--color-ink-200)] bg-[var(--color-surface)] text-[var(--color-ink-900)] hover:border-[var(--color-ink-300)]",
              )}
            >
              {p && <span className="font-mono text-xs text-[var(--color-ink-500)]">{p.position}</span>}
              {t(STAGE_LABEL[s])}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
