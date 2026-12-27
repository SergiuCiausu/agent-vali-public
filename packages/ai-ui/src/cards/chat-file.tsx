import { FileImage, FileSpreadsheet, FileText } from "lucide-react";

/** readChatFile's result (apps/web tools/chat-files.ts): the file read again. */
export type ChatFileData = { name: string; kind: "image" | "pdf" | "xlsx" | "text"; pages: number | null; sizeText: string | null };

export const isChatFile = (d: unknown): d is ChatFileData =>
  !!d && typeof d === "object" && typeof (d as ChatFileData).name === "string" && ["image", "pdf", "xlsx", "text"].includes((d as ChatFileData).kind);

export function ChatFileCard({ data }: { data: ChatFileData }) {
  const Icon = data.kind === "image" ? FileImage : data.kind === "xlsx" ? FileSpreadsheet : FileText;
  const extra = [data.pages ? `${data.pages} ${data.pages === 1 ? "pagină" : "pagini"}` : null, data.sizeText].filter(Boolean).join(" · ");
  return (
    <div className="inline-flex max-w-full items-center gap-2 self-start rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink-700)]">
      <Icon className="size-4 shrink-0 text-[var(--color-ink-500)]" aria-hidden />
      <span className="truncate">Am citit „{data.name}”</span>
      {extra && <span className="shrink-0 text-xs text-[var(--color-ink-500)]">{extra}</span>}
    </div>
  );
}
