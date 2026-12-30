"""
Exports what the live demo page (demo/index.html) needs to run the models in a browser:

  demo/model.json   the LightGBM trees, the logistic regression's numbers, the test metrics
  demo/sample.json  a random sample of the 2023 test year: the raw balance-sheet lines the
                    features are built from (no CUI, no name), the outcome, and Python's own
                    predictions, so the page can show its results match Python's

    python -m risk.demo [--n 10000]      (after risk.train)

The page rebuilds the features from the raw lines in JavaScript and walks the trees itself,
so the page checks two things: the trees on Python's own feature values give Python's
predictions exactly, and its features from the raw lines agree with Python's (to ~1e-12:
numpy's log1p and the browser's can differ in the last bit).
"""
from __future__ import annotations

import argparse
import json

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd

from risk.data import load
from risk.features import FEATURES, NUMERIC
from risk.paths import DATA, ML, REPORTS

OUT = ML / "demo"
# The year-t lines the features use, in this order (net = net_profit - net_loss).
LINES_T = ["turnover", "total_revenue", "total_expenses", "net", "fixed_assets", "current_assets", "inventories",
           "receivables", "cash", "debts", "equity", "paid_capital", "employees"]
LINES_PREV = ["turnover", "net", "equity", "employees"]
MISSING = {"None": 0, "Zero": 1, "NaN": 2}


def sig(x: float, digits: int = 10) -> float:
    return float(f"{x:.{digits}g}")


def export_trees(booster: lgb.Booster) -> dict:
    """Each tree as flat arrays: node i is a split when feat[i] >= 0, else a leaf."""
    dump = booster.dump_model()
    cats = dump["pandas_categorical"][0]
    trees = []
    for info in dump["tree_info"]:
        feat, thr, cat, dleft, miss, left, right, value, count = [], [], [], [], [], [], [], [], []

        def add(n: dict) -> int:
            i = len(feat)
            for a in (feat, thr, cat, dleft, miss, left, right, value, count):
                a.append(None)
            if "split_feature" not in n:
                feat[i], value[i], count[i] = -1, sig(n["leaf_value"], 12), int(n.get("leaf_count", 0))
                thr[i] = cat[i] = dleft[i] = miss[i] = left[i] = right[i] = 0
                return i
            feat[i], dleft[i], miss[i] = n["split_feature"], int(n["default_left"]), MISSING[n["missing_type"]]
            value[i], count[i] = sig(n["internal_value"], 12), int(n["internal_count"])
            if n["decision_type"] == "==":
                thr[i], cat[i] = [int(c) for c in str(n["threshold"]).split("||")], 1
            else:
                thr[i], cat[i] = n["threshold"], 0
            left[i] = add(n["left_child"])
            right[i] = add(n["right_child"])
            return i

        add(info["tree_structure"])
        trees.append(dict(f=feat, t=thr, c=cat, d=dleft, m=miss, l=left, r=right, v=value, n=count))
    return {"features": dump["feature_names"], "caen2": cats, "trees": trees}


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

    booster = lgb.Booster(model_file=str(DATA / "models" / "lightgbm.txt"))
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

    lgbm_p = booster.predict(s[FEATURES])
    lr_p = logistic.predict_proba(s[FEATURES])[:, 1]
    contrib = booster.predict(s[FEATURES].iloc[:200], pred_contrib=True)

    feats = s[NUMERIC].to_numpy(float)
    rows = []
    for i in range(len(s)):
        rows.append([
            int(s.y.iat[i]), str(caen2[i]), str(form[i]), int(t2[i]),
            [sig(x) for x in t.iloc[i].to_numpy(float)],
            [sig(x) for x in p.iloc[i].to_numpy(float)] if had_prev[i] else None,
            sig(float(lgbm_p[i]), 12), sig(float(lr_p[i]), 12),
            # Python's own feature values, exact (repr), so the trees can be checked on the same inputs.
            [None if (isinstance(v, float) and np.isnan(v)) else (int(v) if float(v).is_integer() else float(v))
             for v in feats[i]] + [str(s.caen2.iat[i])],
        ])

    OUT.mkdir(exist_ok=True)
    model = {
        "lightgbm": export_trees(booster),
        "logistic": export_logistic(logistic),
        "metrics": metrics,
        "test_year": test_year,
        "lines_t": LINES_T,
        "lines_prev": LINES_PREV,
    }
    (OUT / "model.json").write_text(json.dumps(model, separators=(",", ":")), encoding="utf-8")
    sample = {
        "test_year": test_year,
        "fields": ["y", "caen2", "form", "filed_t2", "t", "prev", "py_lgbm", "py_logistic", "py_features"],
        "rows": rows,
        # TreeSHAP from LightGBM for the first 200 rows, to check the page's own TreeSHAP.
        "py_contrib": [[sig(float(x), 10) for x in r] for r in contrib],
    }
    (OUT / "sample.json").write_text(json.dumps(sample, separators=(",", ":")), encoding="utf-8")
    for f in ("model.json", "sample.json"):
        print(f"{OUT / f}: {(OUT / f).stat().st_size / 1e6:.1f} MB")
    print(f"{len(s)} test companies of {test_year}, {int(s.y.sum())} stopped filing; "
          f"{len(model['lightgbm']['trees'])} trees")


if __name__ == "__main__":
    main()
