/*
 * Did the model get a test company right, and why? A verdict at the flag line (the F1 threshold
 * picked on the validation year, stored in model.json), the factors behind the score in plain
 * words, a likely story for the case, and how often companies with a similar score stopped.
 */
(function (root) {
  "use strict";

  const lei = (v) => {
    const a = Math.abs(v), s = v < 0 ? "−" : "";
    if (a >= 1e9) return s + (a / 1e9).toFixed(1) + "bn lei";
    if (a >= 1e6) return s + (a / 1e6).toFixed(1) + "M lei";
    if (a >= 1e4) return s + Math.round(a / 1e3) + "k lei";
    return s + Math.round(a).toLocaleString("en-US") + " lei";
  };
  const pct = (v, d = 1) => (v * 100).toFixed(d) + "%";
  const people = (n) => (Math.round(n) === 1 ? "1 person" : Math.round(n) + " people");
  const staff = (n) => (Math.round(n) === 0 ? "none" : String(Math.round(n)));

  // Features that describe the same fact share a topic, so only the strongest one is said.
  const TOPIC = {
    margin: "result", loss: "result", loss_two_years: "result2",
    employees_change: "staff", log_employees: "staff", no_employees: "staff",
    turnover_change: "turnover", turnover_halved: "turnover", slog_turnover: "turnover",
    equity_change: "equity", slog_equity: "equity", equity_negative: "equity",
    had_prev: "history", filed_t2: "history2",
  };

  // Score bands for "companies with a similar score".
  function bands(flag) {
    return [0, 0.01, 0.02, 0.04, 0.07, flag, 0.2, 0.35, 0.6, 1.000001];
  }

  /** One feature as a plain sentence about this company; sign = +1 when it raised the risk. */
  function phrase(k, f, c, industry, sign) {
    const t = c.t, p = c.prev;
    const moved = (a, b, what, fmt) => {
      if (a === b) return b === 0 && what === "Staff" ? "No staff, as the year before" : `${what} unchanged at ${fmt(b)}`;
      if (fmt(a) === fmt(b)) return `${what} about the same (${fmt(b)})`;
      return `${what} ${b > a ? "rose" : "fell"} from ${fmt(a)} to ${fmt(b)}`;
    };
    switch (k) {
      case "margin": case "loss":
        if (t.turnover <= 0) return t.net < 0 ? `A loss of ${lei(-t.net)} with no turnover` : t.net > 0 ? `A profit of ${lei(t.net)} with no turnover` : "No turnover and no result";
        if (t.net > t.turnover) return `Profit bigger than turnover (${lei(t.net)} on ${lei(t.turnover)}): income from outside the business, such as selling assets`;
        return t.net >= 0 ? `Profit of ${lei(t.net)} on ${lei(t.turnover)} turnover (${pct(f.margin, 0)} margin)`
          : `Loss of ${lei(-t.net)} on ${lei(t.turnover)} turnover`;
      case "employees_change": return p ? moved(Math.round(p.employees), Math.round(t.employees), "Staff", staff) : "No balance sheet the year before";
      case "log_employees": case "no_employees": return t.employees > 0 ? `Staff of ${people(t.employees)}` : "No staff";
      case "turnover_change": return p ? moved(p.turnover, t.turnover, "Turnover", lei) : "No balance sheet the year before";
      case "turnover_halved": return f.turnover_halved ? `Turnover more than halved (${lei(p.turnover)} → ${lei(t.turnover)})` : null;
      case "equity_change": return p ? moved(p.equity, t.equity, "Equity", lei) : "No balance sheet the year before";
      case "cash_to_debts": return t.debts > 0 ? `Cash of ${lei(t.cash)} against debts of ${lei(t.debts)}` : `No debts, cash of ${lei(t.cash)}`;
      case "debt_ratio": return Number.isNaN(f.debt_ratio) ? null : f.debt_ratio >= 10 ? "Debts over 10 times its assets" : `Debts are ${pct(f.debt_ratio, 0)} of assets`;
      case "fixed_share": return Number.isNaN(f.fixed_share) ? null : sign > 0
        ? `Few fixed assets (${pct(f.fixed_share, 0)} of assets): with no machines or buildings, a company can close easily`
        : `Fixed assets (machines, buildings) are ${pct(f.fixed_share, 0)} of assets: companies with them rarely just vanish`;
      case "receivable_days": return Number.isNaN(f.receivable_days) ? null : `Receivables equal ${Math.round(f.receivable_days)} days of sales`;
      case "inventory_days": return Number.isNaN(f.inventory_days) ? null : `Inventory equals ${Math.round(f.inventory_days)} days of sales`;
      case "expense_ratio": return Number.isNaN(f.expense_ratio) ? null : `Expenses are ${pct(f.expense_ratio, 0)} of revenue`;
      case "caen2": return `Its industry (${industry})`;
      case "slog_turnover": return `Turnover of ${lei(t.turnover)}`;
      case "slog_assets": return `Assets of ${lei(t.fixed_assets + t.current_assets)}`;
      case "slog_equity": case "equity_negative": return t.equity < 0 ? `Negative equity of ${lei(t.equity)}` : `Equity of ${lei(t.equity)}`;
      case "slog_debts": return `Debts of ${lei(t.debts)}`;
      case "slog_cash": return `Cash of ${lei(t.cash)}`;
      case "had_prev": return f.had_prev ? "Filed the year before" : "No balance sheet the year before";
      case "filed_t2": return f.filed_t2 ? "Filed two years before too: an established company" : "No balance sheet two years before: a young company, or a gap in filing";
      case "full_form": return f.full_form ? "Files the full balance sheet" : "Files the micro balance sheet";
      case "paid_capital_min": return f.paid_capital_min ? "Share capital at the 200 lei minimum" : "Share capital above the minimum";
      case "loss_two_years": return f.loss_two_years ? "A loss two years running" : null;
      default: return null;
    }
  }

  /** The strongest factors on each side, as sentences (deduplicated: margin and loss say the same). */
  function factors(FEATURES, phi, f, c, industry, n = 3, min = 0.05) {
    const items = FEATURES.map((k, i) => ({ k, v: phi[i] })).filter((x) => Math.abs(x.v) >= min);
    const side = (sign) => {
      const out = [], seen = new Set();
      for (const x of items.filter((x) => Math.sign(x.v) === sign).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))) {
        const s = phrase(x.k, f, c, industry, sign), topic = TOPIC[x.k] || x.k;
        if (s && !seen.has(s) && !seen.has("topic:" + topic)) { seen.add(s); seen.add("topic:" + topic); out.push(s); }
        if (out.length === n) break;
      }
      return out;
    };
    return { up: side(1), down: side(-1) };
  }

  /** Facts the stories read. */
  function facts(c, f) {
    const t = c.t, p = c.prev;
    const staffDrop = !!p && p.employees >= 1 && t.employees < p.employees && t.employees <= 1;
    const warnings = [];
    if (t.equity < 0) warnings.push("negative equity");
    if (t.net < 0) warnings.push(f.loss_two_years ? "a loss two years running" : "a loss");
    if (f.turnover_halved) warnings.push("turnover more than halved");
    if (staffDrop) warnings.push(`staff down from ${Math.round(p.employees)} to ${Math.round(t.employees)}`);
    else if (t.employees <= 0) warnings.push("no staff");
    if (!p) warnings.push("no filing the year before");
    return {
      profitable: t.net > 0,
      healthy: t.net >= 0 && t.equity > 0,
      cashCovers: t.cash >= t.debts,
      staffDrop,
      tiny: t.turnover < 10000,
      young: !p,
      noStaff: t.employees <= 0,
      warnings,
    };
  }

  const list = (xs) => (xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  /** Factor sentences inside a story: lower case, without the explanation after a colon. */
  const brief = (xs) => list(xs.map((x) => lower(x.split(": ")[0])));

  /** Which story fits: an id (for counting) and the sentence. */
  function story(kind, c, F, fx) {
    if (kind === "missed") {
      if ((F.profitable || F.healthy) && F.staffDrop) {
        return ["owner", `${F.profitable ? "A profitable company" : "A company in good standing (no loss, positive equity)"} whose staff went ${c.t.employees <= 0 ? "to zero" : "down to " + people(c.t.employees)} looks like the owner deciding to close: winding the business down, merging it into another company, or leaving it dormant (a dormant company files a statement of inactivity, which isn’t in this data). A balance sheet can’t see that decision; every model built on financial statements misses these voluntary closures.`];
      }
      if (F.healthy && F.warnings.length === 0) {
        return ["healthy", "Its figures were healthy: it made money and owed less than it owned. Companies like this mostly stop for reasons outside the balance sheet (the owner retires, sells, merges or moves the business into another company)."];
      }
      if (F.warnings.length) {
        return ["outweighed", `The warning signs were there (${list(F.warnings)}), but they weren’t strong enough to push the score over the line: in the training years, most companies with the same signs kept going.`];
      }
      return ["looked-normal", "Its figures looked like those of companies that keep going; nothing stood out enough to push the score over the line."];
    }
    if (kind === "false_alarm") {
      if (c.t.net < 0 || c.t.equity < 0) {
        return ["survived", `It looked like a company in trouble (${list(F.warnings.length ? F.warnings : ["weak figures"])}), and many companies like it do stop. This one kept going: struggling companies often survive because the owner puts money in, debts get rescheduled, or a bad year is followed by a better one.`];
      }
      if (F.young) {
        return ["young", "A young company: this was its first balance sheet, or it skipped the year before. New companies close far more often than established ones, so the model is cautious with them. This one got through its early years."];
      }
      if (F.tiny && F.noStaff) {
        return ["shell", "A near-empty company (almost no turnover, no staff) that keeps filing. Many such companies stop; others are kept alive as dormant shells, for a future project or to hold an asset, and keep filing small balance sheets."];
      }
      return ["looked-risky", `It shared the profile of companies that stop${fx.up.length ? " (" + brief(fx.up.slice(0, 2)) + ")" : ""}, but kept filing anyway. A score over the line means a raised chance, not a certainty: most flagged companies still keep going.`];
    }
    if (kind === "caught") {
      return ["caught", fx.up.length ? `What gave it away: ${brief(fx.up)}.` : "Several small warning signs added up."];
    }
    return ["clear", fx.down.length ? `Why it looked safe: ${brief(fx.down)}.` : "Nothing in its figures pointed to closing."];
  }

  const KINDS = {
    caught: { title: "Caught it", term: "true positive", good: true },
    missed: { title: "Missed it", term: "false negative", good: false },
    false_alarm: { title: "False alarm", term: "false positive", good: false },
    clear: { title: "Correctly clear", term: "true negative", good: true },
  };

  /**
   * opts: { FEATURES, phi, features, company, score, flag, rate, outcome (0/1 or null when edited),
   *         industry (name), pool: [{score, y}] the sample, years: [t+1, t+2] }
   */
  function judge(o) {
    const flagged = o.score >= o.flag;
    const fx = factors(o.FEATURES, o.phi, o.features, o.company, o.industry);
    const F = facts(o.company, o.features);
    // Similar scores: the band this score falls in.
    const B = bands(o.flag);
    let b = 0;
    while (b < B.length - 2 && o.score >= B[b + 1]) b++;
    const lo = B[b], hi = B[b + 1];
    const inBand = o.pool.filter((x) => x.score >= lo && x.score < hi);
    const stoppedInBand = inBand.reduce((a, x) => a + x.y, 0);
    const group = { lo, hi: Math.min(hi, 1), n: inBand.length, stopped: stoppedInBand };

    const res = { flagged, factors: fx, group, warnings: F.warnings };
    if (o.outcome === null || o.outcome === undefined) return res;
    const kind = o.outcome ? (flagged ? "caught" : "missed") : (flagged ? "false_alarm" : "clear");
    const [storyId, text] = story(kind, o.company, F, fx);
    const softened = kind === "missed" && o.score >= o.rate;
    const close = kind === "missed" && o.score >= 0.6 * o.flag ? `It came close: ${pct(o.score)} against the ${pct(o.flag)} line.` : null;
    return Object.assign(res, {
      kind, storyId, story: text, close,
      title: softened ? "Missed it, but scored above average" : KINDS[kind].title,
      term: KINDS[kind].term, good: KINDS[kind].good,
    });
  }

  root.ClosureVerdict = { judge, bands, KINDS, lei, pct };
})(typeof window !== "undefined" ? window : globalThis);
