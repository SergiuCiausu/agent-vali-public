/**
 * The three answers to "whole equipment or only the listed products?"
 * (docs/item-scope-plan.md): the askItemScope card and the need card send
 * the same message for each. Pure.
 */
export type ItemScope = "equipment" | "pieces" | "ask_client";

export type ScopeOption = { scope: ItemScope; label: string; detail: string; ask: string };

export function scopeOptions(name: string): ScopeOption[] {
  return [
    {
      scope: "equipment",
      label: "Echipamentul întreg",
      detail: `${name} ca o singură poziție, cu produsele în componența lui: un furnizor de echipamente, un preț pe tot.`,
      ask: `Clientul vrea echipamentul întreg: ${name}.`,
    },
    {
      scope: "pieces",
      label: "Doar produsele enumerate",
      detail: "Fiecare produs pe poziția lui, cotat separat, de la orice furnizor.",
      ask: `Clientul vrea doar produsele enumerate, fiecare separat, nu ${name} întreg.`,
    },
    {
      scope: "ask_client",
      label: "Nu știu, întreb clientul",
      detail: "Întrebarea intră pe lista pentru client; pozițiile rămân cum sunt.",
      ask: `Nu știu dacă clientul vrea ${name} întreg sau doar produsele. Pune întrebarea pe lista pentru client.`,
    },
  ];
}
