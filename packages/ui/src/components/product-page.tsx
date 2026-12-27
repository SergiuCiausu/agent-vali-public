import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { PRODUCT_PAGE_LABEL, productPage, type ProductPage } from "@agent-vali/core";
import { cn } from "../cn";
import { buttonVariants } from "./button";

/** What the server read, or only the saved address. Checked again here: a card can be older than the check. */
type Page = ProductPage | string | null | undefined;

function safe(page: Page): ProductPage | null {
  if (!page || typeof page === "string") return productPage(page);
  const checked = productPage(page.url, null, page.kind);
  return checked && { ...checked, otherSite: page.otherSite };
}

/**
 * "Vezi pe site": a product's page on its supplier's site, in a new tab
 * (docs/product-page-links-plan.md). Draws nothing without a page to open.
 * Only for the app's own cards: it shows who the supplier is.
 */
export function ProductPageButton({ page: raw, name, className, onOpen }: {
  page: Page;
  /** The product, for screen readers. */
  name: string;
  className?: string;
  onOpen?: () => void;
}) {
  const page = safe(raw);
  if (!page) return null;
  const text = PRODUCT_PAGE_LABEL[page.kind];
  return (
    <a
      href={page.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onOpen}
      aria-label={`${text}: ${name}${page.otherSite ? " (nu e pe site-ul furnizorului)" : ""}, se deschide într-o filă nouă`}
      title={page.otherSite ? "Linkul nu e pe site-ul furnizorului; verifică-l" : undefined}
      className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "h-8 gap-1.5 px-2.5 font-sans text-xs", page.otherSite && "text-[var(--color-warn)]", className)}
    >
      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
      {text}
    </a>
  );
}

/** The product's name as a link to the same page; plain text when there is none. */
export function ProductPageLink({ page: raw, className, children }: { page: Page; className?: string; children: ReactNode }) {
  const page = safe(raw);
  if (!page) return <span className={className}>{children}</span>;
  return (
    <a href={page.url} target="_blank" rel="noopener noreferrer" className={cn(className, "hover:underline")}>
      {children}
    </a>
  );
}
