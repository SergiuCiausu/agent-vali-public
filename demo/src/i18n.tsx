import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Lang = "en" | "ro";
export type Bi = { en: string; ro: string };

const KEY = "agent-vali-demo-lang";

interface I18n {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Picks the string for the current language. */
  t: (s: Bi) => string;
}

const Ctx = createContext<I18n | null>(null);

function initialLang(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    return v === "ro" ? "ro" : "en";
  } catch {
    return "en";
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
  }, [lang]);
  const value = useMemo<I18n>(() => ({ lang, setLang, t: (s) => s[lang] }), [lang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n outside I18nProvider");
  return v;
}
