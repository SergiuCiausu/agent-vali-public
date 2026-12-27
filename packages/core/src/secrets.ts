/**
 * Credentials never reach the assistant or its saved conversations
 * (docs/ai-guardrails-plan.md, step 2). Only secrets with a known shape or a
 * label ("parola: …") are found: an unlabelled password gets through, and the
 * prompt's rule is what is left for it.
 */
import { neutralizeTags, sanitizeUntrusted } from "./untrusted";

export const HIDDEN = "[ascuns]";

/** Shapes nothing else in the app has: product codes, AWBs, order numbers and record ids don't match. */
const SHAPES: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  // Anthropic, OpenAI, Clerk and Stripe, webhook secrets
  /\bsk-ant-[\w-]{10,}/g,
  /\bsk-(?:proj-)?[A-Za-z0-9]{20,}/g,
  /\b[sr]k_(?:live|test)_[A-Za-z0-9]{10,}/g,
  /\bwhsec_[\w+/=-]{16,}/g,
  // Google: API key, access token, refresh token, client secret
  /\bAIza[\w-]{30,}/g,
  /\bya29\.[\w-]{20,}/g,
  /(?<![\w/])1\/\/0[\w-]{20,}/g,
  /\bGOCSPX-[\w-]{20,}/g,
  // CRM: access and refresh tokens, client id
  /\b1000\.[0-9a-f]{32}\.[0-9a-f]{32}\b/gi,
  /\b1000\.[A-Z0-9]{28,}\b/g,
  // GitHub, AWS, signed session tokens
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bAKIA[A-Z0-9]{16}\b/g,
  /\beyJ[\w-]{8,}\.eyJ[\w-]{8,}(?:\.[\w-]*)?/g,
];

const NAME = String.raw`parol(?:a|ă|ei)|password|passwd|pwd|api[ _-]?key|chei[ae] api|client[ _-]?secret|(?:access|refresh|auth)[ _-]?token`;
/** "parola: x", "password=x", "\"apiKey\": \"x\"". */
const LABELLED = new RegExp(String.raw`(?<!\p{L})((?:${NAME})["']?\s*[:=]\s*["']?)(?!\[ascuns\])[^\s,;"'<>]{4,}`, "giu");
/** "parola mea este x": only with a digit in it, so "parola este greșită" stays. */
const SPOKEN = new RegExp(String.raw`(?<!\p{L})((?:${NAME})(?:\s+\p{L}+){0,3}?\s+(?:e|este|is)\s+["'„”]?)(?=[^\s,;"'<>]*\d)[^\s,;"'<>]{4,}`, "giu");
const BEARER = /\b(Bearer\s+)[\w.~+/=-]{16,}/gi;

export function redactSecrets(text: string): string {
  let out = text;
  for (const re of SHAPES) out = out.replace(re, HIDDEN);
  return out.replace(BEARER, `$1${HIDDEN}`).replace(LABELLED, `$1${HIDDEN}`).replace(SPOKEN, `$1${HIDDEN}`);
}

/** The blocks the app writes for the assistant, and the fences of our prompts. Outside text must not fake one. */
const ASSISTANT_TAGS = ["stare", "despre", "pagina", "fisier", "untrusted", "system"] as const;

/** Any text on its way to the assistant: no invisible characters, no fake blocks, no credentials. */
export const cleanForAssistant = (text: string): string => redactSecrets(neutralizeTags(sanitizeUntrusted(text), ASSISTANT_TAGS));
