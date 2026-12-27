import { useCallback, useEffect, useState } from "react";
import { CHAT_EFFORTS, CHAT_TIER_LABELS, CHAT_TIERS, DEFAULT_CHAT_MODEL, DEFAULT_EFFORT, EFFORT_LABELS, chatModelOf, isChatEffort, isChatTier, type ChatModel } from "@agent-vali/core/chat_models";

/** Per browser, for every chat (page, panel, voice): the user's pick, not the conversation's. */
const KEY = "agent-vali:chat-model";

/** The pick to send with the next message; the default where there is no storage. */
export function readChatModel(): ChatModel {
  try {
    return chatModelOf(JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null"));
  } catch {
    return DEFAULT_CHAT_MODEL;
  }
}

function useChatModel(): [ChatModel, (m: ChatModel) => void] {
  // The default on the first render (as on the server), the stored pick after it.
  const [model, setModel] = useState<ChatModel>(DEFAULT_CHAT_MODEL);
  useEffect(() => setModel(readChatModel()), []);
  const save = useCallback((m: ChatModel) => {
    setModel(m);
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(m));
    } catch {
      // private mode: the pick lasts for this page only
    }
  }, []);
  return [model, save];
}

const SELECT =
  "h-7 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-1.5 text-xs text-[var(--color-ink-700)] focus:border-[var(--color-brand-500)] focus:outline-none disabled:opacity-60";

/** Model and effort for the next messages (from lead-discovery, docs/commander-plan.md step 6). */
export function ModelPicker({ disabled }: { disabled?: boolean }) {
  const [model, setModel] = useChatModel();
  return (
    <div className="flex items-center gap-1.5">
      <select
        aria-label="Model"
        title={CHAT_TIER_LABELS[model.tier].hint}
        className={SELECT}
        value={model.tier}
        disabled={disabled}
        onChange={(e) => {
          const tier = e.target.value;
          if (isChatTier(tier)) setModel({ tier, effort: DEFAULT_EFFORT[tier] });
        }}
      >
        {CHAT_TIERS.map((t) => (
          <option key={t} value={t} title={CHAT_TIER_LABELS[t].hint}>
            {CHAT_TIER_LABELS[t].label}
          </option>
        ))}
      </select>
      <select
        aria-label="Efort"
        className={SELECT}
        value={model.effort}
        disabled={disabled}
        onChange={(e) => {
          const effort = e.target.value;
          if (isChatEffort(effort)) setModel({ ...model, effort });
        }}
      >
        {CHAT_EFFORTS.map((x) => (
          <option key={x} value={x}>
            {EFFORT_LABELS[x]}
          </option>
        ))}
      </select>
    </div>
  );
}
