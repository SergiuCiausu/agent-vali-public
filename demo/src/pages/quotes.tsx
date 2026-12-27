import { useI18n } from "../i18n";

/**
 * The line that says which real core files a screen runs. The quote ranking and
 * the offer that lived here moved into the deal page (components/deals/*).
 */
export function CoreNote({ files }: { files: string }) {
  const { t } = useI18n();
  return (
    <p className="text-xs text-[var(--color-ink-500)]">
      {t({ en: "Runs the real code: ", ro: "Rulează codul real: " })}
      <code className="font-mono text-[var(--color-ink-700)]">{files}</code>
      {t({ en: ". Reasons and labels it returns are in Romanian, as in the app.", ro: "." })}
    </p>
  );
}
