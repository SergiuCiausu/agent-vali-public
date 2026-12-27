import { useCallback, useEffect, useRef, useState } from "react";
import type { ThreadSummary } from "./protocol";
import type { ChatTransport } from "./use-chat";

/**
 * The caller's recent conversations (GET /api/ai). Null while the first load
 * runs; an empty list when it fails. `refresh` loads it again.
 */
export function useThreads(transport: ChatTransport, enabled = true) {
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [version, setVersion] = useState(0);
  const transportRef = useRef(transport);
  transportRef.current = transport;

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const t = transportRef.current;
    (async () => {
      const token = t.getToken ? await t.getToken() : null;
      const res = await fetch(t.endpoint, { credentials: "include", headers: token ? { authorization: `Bearer ${token}` } : {} });
      return res.ok ? ((await res.json()) as ThreadSummary[] | null) ?? [] : [];
    })()
      .catch(() => [] as ThreadSummary[])
      .then((list) => {
        if (live) setThreads(list);
      });
    return () => {
      live = false;
    };
  }, [version, enabled]);

  return { threads, refresh };
}
