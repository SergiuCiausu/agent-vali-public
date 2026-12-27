import { BadgeCheck, Globe, Mail } from "lucide-react";

const bare = (url: string) => url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/[/?#].*$/, "");
const row = "inline-flex max-w-full min-w-0 items-center gap-1.5 text-xs hover:underline";

/**
 * A supplier in a list: its name, website and email, nothing else
 * (docs/simple-provider-card-plan.md). Inside a checkbox's label the links
 * still open, without ticking it.
 */
export function ProviderContact({ name, website, email, verified }: { name: string; website?: string | null; email?: string | null; verified?: boolean }) {
  return (
    <span className="flex w-full min-w-0 flex-col items-start gap-1">
      <span className="flex max-w-full items-start gap-1 text-sm font-medium text-[var(--color-ink-900)]">
        <span title={name} className="line-clamp-2 min-w-0 break-words">{name}</span>
        {verified && (
          <span title="Verificat pe site-ul lui" className="mt-0.5 shrink-0">
            <BadgeCheck className="size-3.5 text-[var(--color-ok)]" aria-label="verificat pe site-ul lui" />
          </span>
        )}
      </span>
      {website && (
        <a href={/^https?:\/\//i.test(website) ? website : `https://${website}`} title={website} target="_blank" rel="noopener noreferrer" className={`${row} text-[var(--color-brand-700)]`}>
          <Globe className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{bare(website)}</span>
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} title={email} className={`${row} text-[var(--color-ink-700)]`}>
          <Mail className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{email}</span>
        </a>
      )}
    </span>
  );
}
