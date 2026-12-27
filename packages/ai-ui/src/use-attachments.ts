import { useCallback, useEffect, useRef, useState } from "react";
import { FILES_MAX, pastedName, sizeError, type ChatFileKind } from "@agent-vali/core/chat_files";
import type { SentFile } from "./protocol";
import type { ChatTransport } from "./use-chat";

/**
 * Files pasted, dropped or picked in the chat box (docs/chat-files-plan.md).
 * Each goes up at once: an upload URL from /api/ai/files, the bytes straight
 * to Convex storage, then "add" checks what arrived. The message carries only
 * the ids. The server checks everything again; the checks here only spare an
 * upload that would be refused.
 */

export type Attachment = {
  key: string;
  name: string;
  size: number;
  state: "uploading" | "ready" | "error";
  /** A local preview of a picture, while it's in the box. */
  preview?: string;
  file?: SentFile;
  error?: string;
};

let seq = 0;

/** A guess from the browser's type, for the size check before the upload. */
function guessKind(f: File): ChatFileKind {
  if (f.type.startsWith("image/")) return "image";
  if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) return "pdf";
  if (/\.xlsx$/i.test(f.name)) return "xlsx";
  return "text";
}

async function call<T>(t: ChatTransport, body: unknown): Promise<T> {
  const token = t.getToken ? await t.getToken() : null;
  const res = await fetch(`${t.endpoint.replace(/\/$/, "")}/files`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? (res.status === 401 ? "Conectează-te ca să atașezi fișiere." : "Fișierul nu s-a putut atașa. Încearcă din nou."));
  return data;
}

async function upload(t: ChatTransport, file: File, name: string): Promise<SentFile> {
  const { url } = await call<{ url: string }>(t, { op: "url" });
  const put = await fetch(url, { method: "POST", headers: { "content-type": file.type || "application/octet-stream" }, body: file }).catch(() => null);
  const stored = put?.ok ? ((await put.json().catch(() => null)) as { storageId?: string } | null) : null;
  if (!stored?.storageId) throw new Error("Fișierul nu a ajuns. Verifică conexiunea și încearcă din nou.");
  return await call<SentFile>(t, { op: "add", storageId: stored.storageId, name });
}

export function useAttachments(transport: ChatTransport) {
  const [items, setItems] = useState<Attachment[]>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const transportRef = useRef(transport);
  transportRef.current = transport;

  const patch = (key: string, p: Partial<Attachment>) => setItems((all) => all.map((a) => (a.key === key ? { ...a, ...p } : a)));

  const add = useCallback((files: readonly File[]) => {
    const room = FILES_MAX - itemsRef.current.filter((a) => a.state !== "error").length;
    const now = new Date();
    const next: Attachment[] = [];
    for (const [i, f] of files.entries()) {
      const key = `f${Date.now().toString(36)}${(++seq).toString(36)}`;
      const name = pastedName(f.name, f.type, now);
      const tooBig = sizeError(guessKind(f), f.size);
      const error = i >= room ? `Se pot atașa cel mult ${FILES_MAX} fișiere la un mesaj.` : f.size === 0 ? "Fișierul e gol." : tooBig;
      const preview = !error && f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined;
      next.push({ key, name, size: f.size, state: error ? "error" : "uploading", ...(error ? { error } : {}), ...(preview ? { preview } : {}) });
      if (!error) {
        upload(transportRef.current, f, name).then(
          (file) => patch(key, { state: "ready", file, name: file.name }),
          (e: unknown) => patch(key, { state: "error", error: e instanceof Error ? e.message : "Fișierul nu s-a putut atașa." }),
        );
      }
    }
    setItems((all) => [...all, ...next]);
  }, []);

  /** The ×: a file already up and not sent is dropped on the server too. */
  const remove = useCallback((key: string) => {
    const a = itemsRef.current.find((x) => x.key === key);
    if (a?.preview) URL.revokeObjectURL(a.preview);
    if (a?.file) void call(transportRef.current, { op: "remove", fileId: a.file.id }).catch(() => undefined);
    setItems((all) => all.filter((x) => x.key !== key));
  }, []);

  /** After the message went: the files belong to it now. */
  const clear = useCallback(() => {
    for (const a of itemsRef.current) if (a.preview) URL.revokeObjectURL(a.preview);
    setItems([]);
  }, []);

  useEffect(() => () => {
    for (const a of itemsRef.current) if (a.preview) URL.revokeObjectURL(a.preview);
  }, []);

  const ready = items.flatMap((a) => (a.state === "ready" && a.file ? [a.file] : []));
  const uploading = items.some((a) => a.state === "uploading");
  return { items, add, remove, clear, ready, uploading };
}
