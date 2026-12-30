/*
 * The closure model in the browser: features from raw balance-sheet lines (a copy of
 * src/risk/features.py), scikit-learn gradient-boosting trees with TreeSHAP, the logistic
 * regression and the hand-written rule. Data comes from model.json (python -m risk.demo).
 */
(function (root) {
  "use strict";

  const NUMERIC = [
    "slog_turnover", "slog_assets", "log_employees", "slog_equity", "slog_debts", "slog_cash",
    "equity_negative", "loss", "margin", "debt_ratio", "cash_to_debts", "receivable_days",
    "inventory_days", "fixed_share", "expense_ratio", "paid_capital_min", "no_employees",
    "had_prev", "filed_t2", "turnover_change", "employees_change", "equity_change",
    "loss_two_years", "turnover_halved", "full_form",
  ];
  const FEATURES = NUMERIC.concat(["caen2"]);

  // ---- log1p rounded the way numpy rounds it (correctly). Math.log1p can be one bit off, and a
  // value that lands exactly on a split threshold would then take the other branch.
  // Double-double arithmetic: a value is hi + lo.
  const SPLIT = 134217729; // 2^27 + 1
  function twoSum(a, b) { const s = a + b, v = s - a; return [s, (a - (s - v)) + (b - v)]; }
  function twoProd(a, b) {
    const p = a * b;
    let t = SPLIT * a; const ah = t - (t - a), al = a - ah;
    t = SPLIT * b; const bh = t - (t - b), bl = b - bh;
    return [p, ((ah * bh - p) + ah * bl + al * bh) + al * bl];
  }
  function ddAdd(x, y) { const [s, e] = twoSum(x[0], y[0]); const f = e + x[1] + y[1]; const [h, l] = twoSum(s, f); return [h, l]; }
  function ddMul(x, y) { const [p, e] = twoProd(x[0], y[0]); const f = e + x[0] * y[1] + x[1] * y[0]; const [h, l] = twoSum(p, f); return [h, l]; }
  const LN2 = [0.6931471805599453, 2.3190468138462996e-17];
  /** exp(y) for a double y, as a double-double. */
  function ddExp(y) {
    const k = Math.round(y / LN2[0]);
    let r = ddAdd([y, 0], ddMul(LN2, [-k, 0]));          // y - k ln2, |r| < 0.35
    let term = [1, 0], sum = [1, 0];
    for (let n = 1; n < 30; n++) {
      term = ddMul(term, r);
      term = [term[0] / n, term[1] / n];                   // exact enough: n is small
      sum = ddAdd(sum, term);
      if (Math.abs(term[0]) < 1e-34) break;
    }
    const s = Math.pow(2, k);
    return [sum[0] * s, sum[1] * s];
  }
  function log1p(x) {
    if (x === 0 || !Number.isFinite(x)) return Math.log1p(x);
    const [a, aLo] = twoSum(1, x);                         // 1 + x as a double-double
    if (a <= 0) return Math.log1p(x);
    let y = Math.log(a);
    // One Newton step in double-double: y + (1 + x - e^y) / e^y.
    const e = ddExp(y);
    const diff = ddAdd([a, aLo], [-e[0], -e[1]]);
    y = y + (diff[0] + diff[1]) / e[0];
    return y;
  }

  const num = (x) => (x === null || x === undefined || Number.isNaN(+x) ? 0 : +x);
  const slog = (x) => { const v = num(x); return Math.sign(v) * log1p(Math.abs(v)); };
  const clip = (x, lo, hi) => (Number.isNaN(x) ? NaN : Math.min(hi, Math.max(lo, x)));
  const ratio = (a, b, lo, hi) => { a = num(a); b = num(b); return Math.abs(b) > 0 ? clip(a / b, lo, hi) : NaN; };
  const logEmp = (e) => log1p(Math.max(0, num(e)));

  /**
   * company = { t: {turnover, total_revenue, total_expenses, net, fixed_assets, current_assets,
   *   inventories, receivables, cash, debts, equity, paid_capital, employees},
   *   prev: {turnover, net, equity, employees} | null, filed_t2: bool, form: "bl"|"uu", caen2: "25" }
   */
  function features(c) {
    const t = c.t, p = c.prev, had = !!p;
    const assets = num(t.fixed_assets) + num(t.current_assets);
    const net = num(t.net), sales = num(t.turnover);
    const f = {};
    f.slog_turnover = slog(t.turnover);
    f.slog_assets = slog(assets);
    f.log_employees = logEmp(t.employees);
    f.slog_equity = slog(t.equity);
    f.slog_debts = slog(t.debts);
    f.slog_cash = slog(t.cash);
    f.equity_negative = num(t.equity) < 0 ? 1 : 0;
    f.loss = net < 0 ? 1 : 0;
    f.margin = ratio(net, sales, -2, 1);
    f.debt_ratio = ratio(t.debts, assets, 0, 10);
    f.cash_to_debts = ratio(t.cash, t.debts, 0, 10);
    f.receivable_days = ratio(num(t.receivables) * 365, sales, 0, 3650);
    f.inventory_days = ratio(num(t.inventories) * 365, sales, 0, 3650);
    f.fixed_share = ratio(t.fixed_assets, assets, 0, 1);
    f.expense_ratio = ratio(t.total_expenses, t.total_revenue, 0, 10);
    f.paid_capital_min = num(t.paid_capital) <= 200 ? 1 : 0;
    f.no_employees = num(t.employees) <= 0 ? 1 : 0;
    f.had_prev = had ? 1 : 0;
    f.filed_t2 = c.filed_t2 ? 1 : 0;
    f.turnover_change = had ? slog(t.turnover) - slog(p.turnover) : NaN;
    f.employees_change = had ? logEmp(t.employees) - logEmp(p.employees) : NaN;
    f.equity_change = had ? slog(t.equity) - slog(p.equity) : NaN;
    f.loss_two_years = net < 0 && had && num(p.net) < 0 ? 1 : 0;
    f.turnover_halved = had && num(p.turnover) > 0 && sales < 0.5 * num(p.turnover) ? 1 : 0;
    f.full_form = c.form === "bl" ? 1 : 0;
    f.caen2 = c.caen2 || "00";
    return f;
  }

  /** The industry as the trees read it: its closure rate in the training years (overall rate if unseen). */
  function industryRate(model, caen2) {
    const r = model.boosting.rates[caen2];
    return r === undefined ? model.boosting.prior : r;
  }

  /** The vector the trees read: the numbers, then the industry's rate (models.Boosting.matrix). */
  function vector(model, f) {
    return NUMERIC.map((k) => f[k]).concat([industryRate(model, f.caen2)]);
  }

  // scikit-learn's _predict_one_from_raw_data (ensemble/_hist_gradient_boosting/_predictor.pyx):
  // a missing value follows the node's flag, any other value goes left when <= the threshold.
  function goLeft(tr, i, fval) {
    if (Number.isNaN(fval)) return tr.d[i] === 1;
    return fval <= tr.t[i];
  }

  function leafOf(tr, x) {
    let i = 0;
    while (tr.f[i] >= 0) i = goLeft(tr, i, x[tr.f[i]]) ? tr.l[i] : tr.r[i];
    return i;
  }

  function rawScore(model, x) {
    let s = model.boosting.baseline;
    for (const tr of model.boosting.trees) s += tr.v[leafOf(tr, x)];
    return s;
  }

  const sigmoid = (z) => 1 / (1 + Math.exp(-z));

  // ---- TreeSHAP (Lundberg et al. 2018, Algorithm 2: ExtendPath, UnwindPath, UnwoundPathSum),
  // with the training counts as cover: the path-dependent TreeSHAP of shap's TreeExplainer.
  function extend(m, pz, po, pi) {
    const l = m.length;
    m.push({ d: pi, z: pz, o: po, w: l === 0 ? 1 : 0 });
    for (let i = l - 1; i >= 0; i--) {
      m[i + 1].w += po * m[i].w * (i + 1) / (l + 1);
      m[i].w = pz * m[i].w * (l - i) / (l + 1);
    }
  }
  function unwind(m, k) {
    const l = m.length - 1, o = m[k].o, z = m[k].z;
    let next = m[l].w;
    for (let i = l - 1; i >= 0; i--) {
      if (o !== 0) {
        const tmp = m[i].w;
        m[i].w = next * (l + 1) / ((i + 1) * o);
        next = tmp - m[i].w * z * (l - i) / (l + 1);
      } else {
        m[i].w = (m[i].w * (l + 1)) / (z * (l - i));
      }
    }
    for (let i = k; i < l; i++) { m[i].d = m[i + 1].d; m[i].z = m[i + 1].z; m[i].o = m[i + 1].o; }
    m.pop();
  }
  function unwoundSum(m, k) {
    const l = m.length - 1, o = m[k].o, z = m[k].z;
    let next = m[l].w, total = 0;
    if (o !== 0) {
      for (let i = l - 1; i >= 0; i--) {
        const tmp = next * (l + 1) / ((i + 1) * o);
        total += tmp;
        next = m[i].w - tmp * z * (l - i) / (l + 1);
      }
    } else {
      for (let i = l - 1; i >= 0; i--) total += m[i].w / (z * (l - i) / (l + 1));
    }
    return total;
  }
  function shapTree(tr, x, phi) {
    (function rec(j, parent, pz, po, pi) {
      const m = parent.map((e) => ({ d: e.d, z: e.z, o: e.o, w: e.w }));
      extend(m, pz, po, pi);
      if (tr.f[j] < 0) {
        for (let i = 1; i < m.length; i++) phi[m[i].d] += unwoundSum(m, i) * (m[i].o - m[i].z) * tr.v[j];
        return;
      }
      const left = goLeft(tr, j, x[tr.f[j]]);
      const hot = left ? tr.l[j] : tr.r[j], cold = left ? tr.r[j] : tr.l[j];
      let iz = 1, io = 1;
      const k = m.findIndex((e) => e.d === tr.f[j]);
      if (k >= 0) { iz = m[k].z; io = m[k].o; unwind(m, k); }
      rec(hot, m, iz * tr.n[hot] / tr.n[j], io, tr.f[j]);
      rec(cold, m, iz * tr.n[cold] / tr.n[j], 0, tr.f[j]);
    })(0, [], 1, 1, -1);
  }
  function expectedValue(tr) {
    let s = 0;
    for (let i = 0; i < tr.f.length; i++) if (tr.f[i] < 0) s += tr.v[i] * tr.n[i];
    return s / tr.n[0];
  }

  /** Per-feature contributions in log-odds, plus the base value; they add up to the raw score. */
  function shap(model, x) {
    const phi = new Array(FEATURES.length).fill(0);
    let base = model.boosting.baseline;
    for (const tr of model.boosting.trees) {
      if (tr._ev === undefined) tr._ev = expectedValue(tr);
      base += tr._ev;
      shapTree(tr, x, phi);
    }
    return { phi, base };
  }

  function logistic(model, f) {
    const L = model.logistic;
    const raw = NUMERIC.map((k) => f[k]);
    const imputed = raw.map((v, i) => (Number.isNaN(v) ? L.median[i] : v));
    const cols = imputed.concat(L.indicators.map((i) => (Number.isNaN(raw[i]) ? 1 : 0)));
    let z = L.intercept;
    for (let i = 0; i < cols.length; i++) z += L.coef_num[i] * (cols[i] - L.mean[i]) / L.scale[i];
    const col = f.caen2 in L.cat_col ? L.cat_col[f.caen2] : L.unknown_col;
    if (col >= 0) z += L.coef_cat[col];
    return sigmoid(z);
  }

  /** src/risk/models.py rule_score: points for warning signs. */
  function rule(f) {
    const pts = 2 * f.equity_negative + f.loss + f.loss_two_years + 2 * f.turnover_halved
      + f.no_employees + (1 - f.had_prev) + f.paid_capital_min;
    return pts - 0.01 * f.slog_turnover / 20;
  }

  function predict(model, company) {
    return predictFeatures(model, features(company));
  }

  /** The three scores from a feature object (features() or Python's own values). */
  function predictFeatures(model, f) {
    const x = vector(model, f);
    const raw = rawScore(model, x);
    return { features: f, x, boosting: sigmoid(raw), raw, logistic: logistic(model, f), rule: rule(f) };
  }

  /** A sample row (python -m risk.demo) as a company. */
  function fromRow(model, row) {
    const [y, caen2, form, t2, t, prev, pyL, pyR, pyF] = row;
    const T = {};
    model.lines_t.forEach((k, i) => { T[k] = t[i]; });
    let P = null;
    if (prev) { P = {}; model.lines_prev.forEach((k, i) => { P[k] = prev[i]; }); }
    let F = null;
    if (pyF) { F = {}; FEATURES.forEach((k, i) => { F[k] = pyF[i] === null ? NaN : pyF[i]; }); }
    return { company: { t: T, prev: P, filed_t2: t2 === 1, form, caen2 }, y, py: { boosting: pyL, logistic: pyR, features: F } };
  }

  // ---- Metrics, the same definitions as src/risk/evaluate.py
  function order(scores) {
    return scores.map((s, i) => i).sort((a, b) => scores[b] - scores[a]);
  }
  /** Average precision, as scikit-learn computes PR-AUC (ties grouped). */
  function prAuc(y, s) {
    const idx = order(s), P = y.reduce((a, b) => a + b, 0);
    let tp = 0, fp = 0, ap = 0, prevR = 0;
    for (let k = 0; k < idx.length; k++) {
      if (y[idx[k]]) tp++; else fp++;
      if (k + 1 < idx.length && s[idx[k + 1]] === s[idx[k]]) continue;
      const r = tp / P;
      ap += (r - prevR) * (tp / (tp + fp));
      prevR = r;
    }
    return ap;
  }
  function rocAuc(y, s) {
    const idx = order(s).reverse(); // ascending
    let rankSum = 0, i = 0, nPos = 0;
    while (i < idx.length) {
      let j = i;
      while (j + 1 < idx.length && s[idx[j + 1]] === s[idx[i]]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) if (y[idx[k]]) { rankSum += avg; nPos++; }
      i = j + 1;
    }
    const nNeg = y.length - nPos;
    return (rankSum - nPos * (nPos + 1) / 2) / (nPos * nNeg);
  }
  function topShare(y, s, frac) {
    const idx = order(s), k = Math.max(1, Math.round(y.length * frac));
    let hit = 0;
    for (let i = 0; i < k; i++) hit += y[idx[i]];
    return { recall: hit / y.reduce((a, b) => a + b, 0), precision: hit / k };
  }
  /** Points of the precision-recall curve (one per distinct score, thinned). */
  function prCurve(y, s, maxPts) {
    const idx = order(s), P = y.reduce((a, b) => a + b, 0), pts = [];
    let tp = 0;
    for (let k = 0; k < idx.length; k++) {
      tp += y[idx[k]];
      if (k + 1 < idx.length && s[idx[k + 1]] === s[idx[k]]) continue;
      pts.push([tp / P, tp / (k + 1)]);
    }
    if (pts.length <= maxPts) return pts;
    const step = pts.length / maxPts, out = [];
    for (let i = 0; i < maxPts; i++) out.push(pts[Math.floor(i * step)]);
    out.push(pts[pts.length - 1]);
    return out;
  }

  root.ClosureModel = { NUMERIC, FEATURES, features, vector, industryRate, predict, predictFeatures, shap, fromRow, prAuc, rocAuc, topShare, prCurve, sigmoid };
})(typeof window !== "undefined" ? window : globalThis);
