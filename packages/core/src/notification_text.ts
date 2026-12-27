/**
 * What the notification about a new opportunity says, on arrival and once it
 * was processed (docs/new-need-only-notifications-plan.md): which products, not
 * only how many. Pure, so the wording
 * is unit tested; the popup behind the notification explains the rest.
 */
import { fixDiacritics } from "./romanian";

export type NotificationText = { title: string; body: string };
type DealName = { name: string; accountName: string | null };

const NAME_MAX = 60;
const TITLE_MAX = 160;
const BODY_MAX = 240;
/** Products named before "și încă N". */
const NAMED = 2;

const clip = (s: string, max: number) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
};

/** "1 piesă", "2 piese", "20 de piese", "101 piese". */
export function countRo(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  const rest = n % 100;
  return `${n} ${n !== 0 && (rest === 0 || rest >= 20) ? "de " : ""}${many}`;
}

const positions = (n: number) => countRo(n, "poziție", "poziții");

/** "A", "A și B", "A, B și încă 3". */
export function nameList(names: string[]): string {
  const shown = names.slice(0, NAMED).map((n) => clip(n, NAME_MAX));
  const more = names.length - shown.length;
  if (more > 0) return `${shown.join(", ")} și încă ${more}`;
  return shown.join(" și ");
}

const clientOf = (d: DealName) => (d.accountName ? fixDiacritics(d.accountName) : "client necunoscut");

/** "Prefab S.A. · Produse Festo · …", without empty or repeated parts. */
function line(...parts: Array<string | null | undefined>): string {
  return clip([...new Set(parts.map((p) => p?.trim()).filter((p): p is string => !!p))].join(" · "), BODY_MAX);
}

export function newNeedNotification(d: DealName & { needText?: string | null }): NotificationText {
  return { title: clip(`Nevoie nouă: ${clientOf(d)}`, TITLE_MAX), body: line(d.name, d.needText ? clip(d.needText, 120) : null) };
}

/**
 * The new-need notification's text once the automatic processing ended; it
 * replaces the need text. `uncovered` = the products nobody in the list fits.
 */
export function needResultBody(d: DealName, items: string[], uncovered: string[]): string {
  const found = items.length - uncovered.length;
  const none = uncovered.length ? `fără furnizor: ${nameList(uncovered)}` : null;
  if (found === 0) return line(clip(d.name, NAME_MAX), none);
  if (none) return line(clip(d.name, NAME_MAX), `furnizori pentru ${found} din ${positions(items.length)}, ${none}`);
  return line(clip(d.name, NAME_MAX), items.length === 1 ? `furnizori găsiți: ${nameList(items)}` : `furnizori pentru toate cele ${positions(items.length)}`);
}

export function needFailedBody(d: DealName, reason: string): string {
  return line(clip(d.name, NAME_MAX), `nu am putut extrage piesele: ${reason}`);
}

/** The split found pieces, but the client has details to give first: no request is drafted until they come. */
export function needDetailsBody(d: DealName, missing: number): string {
  return line(clip(d.name, NAME_MAX), `${missing === 1 ? "lipsește un detaliu" : `lipsesc ${missing} detalii`} de la client; întrebările sunt pregătite, cererile către furnizori după răspuns`);
}

/** The split isn't sure whether some products are one equipment: the owner chooses before any request is drafted. */
export function needScopeBody(d: DealName, names: string[]): string {
  return line(clip(d.name, NAME_MAX), `de lămurit: ${nameList(names)} întreg sau doar produsele? Cererile către furnizori după alegere`);
}
