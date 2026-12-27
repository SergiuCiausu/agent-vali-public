import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../cn";

/**
 * A list in up to 4 columns (docs/list-columns-plan.md). The count comes from
 * the width of the list itself, not of the screen, so the same list works on a
 * page, in the chat, in a dialog and in the extension.
 *
 * - cards: separate white cards, for a page. Few items keep a card's width.
 * - cells: cells in one frame with thin lines, for a card or a box. Few items share the width.
 * - tiles: the items bring their own ground; only a small gap. Few items share the width.
 *
 * Long words (emails, product codes) wrap instead of running into the next column.
 * Every <li> is a size container: lay its content out with `@sm:` / `@md:`
 * (the item's width), never `sm:` / `md:` (the screen's).
 */
const LOOKS = {
  cards: { gap: 12, min: "16rem", fit: "auto-fill", className: "[&>li]:overflow-hidden [&>li]:rounded-[var(--radius-lg)] [&>li]:bg-[var(--color-surface)] [&>li]:shadow-[var(--shadow-sm)]" },
  // Each cell draws its right and bottom line; the list cuts off the outer ones.
  cells: { gap: 0, min: "16rem", fit: "auto-fit", className: "overflow-hidden [&>li]:-mr-px [&>li]:-mb-px [&>li]:border-r [&>li]:border-b [&>li]:border-[var(--color-ink-100)]" },
  tiles: { gap: 6, min: "15rem", fit: "auto-fit", className: "" },
} as const;

export function CardGrid({ look, className, style, ...rest }: ComponentPropsWithoutRef<"ul"> & { look: keyof typeof LOOKS }) {
  const l = LOOKS[look];
  return (
    <ul
      className={cn("grid break-words [&>li]:@container [&>li]:min-w-0", l.className, className)}
      style={{ gap: l.gap, gridTemplateColumns: `repeat(${l.fit}, minmax(min(100%, max(${l.min}, (100% - ${3 * l.gap}px) / 4)), 1fr))`, ...style }}
      {...rest}
    />
  );
}
