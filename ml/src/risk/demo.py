"""
Exports what the live demo page (demo/index.html) needs to run the models in a browser:

  demo/model.json   the gradient-boosting trees (scikit-learn) and the industry rate table, the
                    logistic regression's numbers, the test metrics
  demo/sample.json  a random sample of the 2023 test year: the raw balance-sheet lines the
                    features are built from (no CUI, no name), the outcome, and Python's own
                    predictions, so the page can show its results match Python's

    python -m risk.demo [--n 10000]      (after risk.train)

The page rebuilds the features from the raw lines in JavaScript and walks the trees itself,
so the page checks three things: the trees on Python's own feature values give Python's
predictions, its features from the raw lines agree with Python's, and its TreeSHAP agrees with
the shap library's TreeExplainer (sample.json carries shap's values for every sampled company).
"""
from __future__ import annotations

import argparse
import json

import joblib
import numpy as np
import pandas as pd

from risk import models
from risk.data import load
from risk.features import FEATURES, NUMERIC
from risk.paths import DATA, ML, REPORTS

OUT = ML / "demo"
# The year-t lines the features use, in this order (net = net_profit - net_loss).
LINES_T = ["turnover", "total_revenue", "total_expenses", "net", "fixed_assets", "current_assets", "inventories",
           "receivables", "cash", "debts", "equity", "paid_capital", "employees"]
LINES_PREV = ["turnover", "net", "equity", "employees"]


def sig(x: float, digits: int = 10) -> float:
    return float(f"{x:.{digits}g}")


def export_boosting(b: models.Boosting) -> dict:
    """
    Each tree as flat arrays (node 0 is the root): f feature index (-1 for a leaf), t threshold
    (value <= t goes left), d 1 when a missing value goes left, l/r children, v value (leaves:
    already scaled by the learning rate), n training companies in the node (TreeSHAP's cover).
    Raw score = baseline + the sum of one leaf per tree. Floats are written in full (repr).
    """
    m = b.model
    big = float(np.finfo(np.float64).max)  # a split on "missing or not" has threshold inf
    trees = []
    for (pred,) in m._predictors:
        nd = pred.nodes
        leaf = nd["is_leaf"].astype(bool)
        trees.append(dict(
            f=np.where(leaf, -1, nd["feature_idx"]).astype(int).tolist(),
            t=[0.0 if lf else min(float(x), big) for x, lf in zip(nd["num_threshold"], leaf)],
            d=nd["missing_go_to_left"].astype(int).tolist(),
            l=nd["left"].astype(int).tolist(), r=nd["right"].astype(int).tolist(),
            v=[float(x) for x in nd["value"]], n=nd["count"].astype(int).tolist(),
        ))
    return {"features": list(b.matrix(pd.DataFrame(columns=FEATURES)).columns), "baseline": float(np.ravel(m._baseline_prediction)[0]),
            "rates": b.rates, "prior": b.prior, "params": b.params, "trees": trees}


def export_logistic(model) -> dict:
    """Imputer, indicators, scaler, one-hot map and coefficients, in the pipeline's column order."""
    pre, lr = model.named_steps["pre"], model.named_steps["lr"]
    num = pre.named_transformers_["num"]
    imp, sc = num.named_steps["simpleimputer"], num.named_steps["standardscaler"]
    ind = [int(i) for i in imp.indicator_.features_] if imp.indicator_ is not None else []
    enc = pre.named_transformers_["cat"]
    n_num = len(NUMERIC) + len(ind)
    coef = lr.coef_[0]
    # Where each industry lands in the one-hot block: run every known code, and an unknown one, through it.
    known = [str(c) for c in enc.categories_[0]]
    probe = pd.DataFrame({"caen2": known + ["zz"]})
    onehot = enc.transform(probe)
    onehot = onehot.toarray() if hasattr(onehot, "toarray") else np.asarray(onehot)
    col = {c: (int(row.argmax()) if row.max() > 0 else -1) for c, row in zip(known + ["zz"], onehot)}
    return {
        "median": [sig(x, 15) for x in imp.statistics_],
        "indicators": ind,
        "mean": [sig(x, 15) for x in sc.mean_],
        "scale": [sig(x, 15) for x in sc.scale_],
        "coef_num": [sig(x, 15) for x in coef[:n_num]],
        "coef_cat": [sig(x, 15) for x in coef[n_num:]],
        "cat_col": {k: v for k, v in col.items() if k != "zz"},
        "unknown_col": col["zz"],
        "intercept": sig(float(lr.intercept_[0]), 15),
    }


def raw_lines(df: pd.DataFrame, lines: list[str]) -> pd.DataFrame:
    d = df.set_index("cui")
    d = d.assign(net=d.net_profit.fillna(0) - d.net_loss.fillna(0))
    return d[lines].fillna(0)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--n", type=int, default=10000, help="test companies in the sample")
    args = ap.parse_args()

    gb = joblib.load(DATA / "models" / "boosting.joblib")
    logistic = joblib.load(DATA / "models" / "logistic.joblib")
    metrics = json.loads((REPORTS / "metrics.json").read_text(encoding="utf-8"))

    ds = pd.read_parquet(DATA / "gold" / "dataset.parquet")
    test_year = int(ds.year.max())
    test = ds[ds.year == test_year]
    s = test.sample(min(args.n, len(test)), random_state=0).reset_index(drop=True)

    filings = load([test_year - 2, test_year - 1, test_year])
    by = {y: g.drop_duplicates("cui") for y, g in filings.groupby("year")}
    cur = by[test_year].set_index("cui")
    t = raw_lines(by[test_year], LINES_T).reindex(s.cui)
    p = raw_lines(by[test_year - 1], LINES_PREV)
    had_prev = s.cui.isin(p.index).to_numpy()
    p = p.reindex(s.cui)
    t2 = s.cui.isin(by[test_year - 2].cui).to_numpy()
    form = cur.form.reindex(s.cui).fillna("").to_numpy()
    caen2 = cur.caen.reindex(s.cui).str[:2].fillna("00").to_numpy()

    gb_p = models.predict(gb, s)
    lr_p = logistic.predict_proba(s[FEATURES])[:, 1]
    shap_v, shap_base = models.shap_values(gb, s)

    feats = s[NUMERIC].to_numpy(float)
    rows = []
    for i in range(len(s)):
        rows.append([
            int(s.y.iat[i]), str(caen2[i]), str(form[i]), int(t2[i]),
            [sig(x) for x in t.iloc[i].to_numpy(float)],
            [sig(x) for x in p.iloc[i].to_numpy(float)] if had_prev[i] else None,
            float(gb_p[i]), sig(float(lr_p[i]), 12),
            # Python's own feature values, exact (repr), so the trees can be checked on the same inputs.
            [None if (isinstance(v, float) and np.isnan(v)) else (int(v) if float(v).is_integer() else float(v))
             for v in feats[i]] + [str(s.caen2.iat[i])],
        ])

    OUT.mkdir(exist_ok=True)
    model = {
        "boosting": export_boosting(gb),
        "logistic": export_logistic(logistic),
        "metrics": metrics,
        "test_year": test_year,
        "lines_t": LINES_T,
        "lines_prev": LINES_PREV,
    }
    (OUT / "model.json").write_text(json.dumps(model, separators=(",", ":")), encoding="utf-8")
    sample = {
        "test_year": test_year,
        "fields": ["y", "caen2", "form", "filed_t2", "t", "prev", "py_boosting", "py_logistic", "py_features"],
        "rows": rows,
        # shap's TreeExplainer for every row (log-odds, in FEATURES order), and its expected value.
        "py_shap_base": shap_base,
        "py_shap": [[sig(float(x), 9) for x in r] for r in shap_v],
    }
    (OUT / "sample.json").write_text(json.dumps(sample, separators=(",", ":")), encoding="utf-8")
    for f in ("model.json", "sample.json"):
        print(f"{OUT / f}: {(OUT / f).stat().st_size / 1e6:.1f} MB")
    print(f"{len(s)} test companies of {test_year}, {int(s.y.sum())} stopped filing; "
          f"{len(model['boosting']['trees'])} trees")


if __name__ == "__main__":
    main()
