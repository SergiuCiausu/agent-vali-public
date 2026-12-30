"""
Gold → models and the report: baselines, tuned logistic regression, tuned gradient boosting
(scikit-learn).

    python -m risk.train [--sample 0.1]

Split by time, never at random:
  train       the oldest label years (all but the newest two)
  validation  the second newest: tuning, the number of trees and the F1 threshold
  test        the newest, used once at the end
Writes reports/metrics.json, reports/*.png and data/models/. --sample trains on a share
of the rows, for a quick end-to-end check.
"""
from __future__ import annotations

import argparse
import json
import sys
import time

import joblib
import numpy as np
import pandas as pd

from risk import evaluate as ev, models
from risk.paths import DATA, GOLD, REPORTS


def split(ds: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    years = sorted(ds.year.unique())
    if len(years) < 3:
        raise ValueError(f"need at least 3 label years, have {years}")
    return ds[ds.year.isin(years[:-2])], ds[ds.year == years[-2]], ds[ds.year == years[-1]]


def tune_logistic(train: pd.DataFrame, val: pd.DataFrame, seed: int = 0) -> tuple[dict, list[dict]]:
    """Penalty strength × class weighting, scored by validation PR-AUC, on up to 400k training rows."""
    sub = train.sample(min(len(train), 400_000), random_state=seed)
    trials = []
    for strength in (0.1, 1.0, 10.0, 100.0):
        for cw in (None, "balanced"):
            m = models.logistic(strength, cw).fit(sub, sub.y)
            trials.append({"strength": strength, "class_weight": cw, "val_pr_auc": ev.scores(val.y.to_numpy(), models.predict(m, val), prob=False)["pr_auc"]})
            print(f"    logistic strength={strength:<6} class_weight={str(cw):<8} val PR-AUC {trials[-1]['val_pr_auc']:.4f}", flush=True)
    best = max(trials, key=lambda t: t["val_pr_auc"])
    return {"strength": best["strength"], "class_weight": best["class_weight"]}, trials


def tune_boosting(train: pd.DataFrame, val: pd.DataFrame) -> tuple[dict, list[dict], models.Boosting]:
    """Leaves × minimum companies per leaf; trees chosen on the validation year; scored by its PR-AUC."""
    trials, best_model = [], None
    for leaves in (15, 63):
        for min_leaf in (100, 1000):
            m = models.fit_boosting(train, val, max_leaf_nodes=leaves, min_samples_leaf=min_leaf)
            ap = ev.scores(val.y.to_numpy(), models.predict(m, val), prob=False)["pr_auc"]
            trials.append({"max_leaf_nodes": leaves, "min_samples_leaf": min_leaf, "trees": m.trees, "val_pr_auc": ap})
            print(f"    boosting leaves={leaves:<3} min_leaf={min_leaf:<5} trees={m.trees:<5} val PR-AUC {ap:.4f}", flush=True)
            if best_model is None or ap > max(t["val_pr_auc"] for t in trials[:-1]):
                best_model = m
    best = max(trials, key=lambda t: t["val_pr_auc"])
    return {k: best[k] for k in ("max_leaf_nodes", "min_samples_leaf", "trees")}, trials, best_model


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--sample", type=float, default=1.0, help="share of rows to use (quick runs)")
    ap.add_argument("--no-charts", action="store_true")
    a = ap.parse_args()
    t0 = time.time()

    ds = pd.read_parquet(GOLD / "dataset.parquet")
    ds["caen2"] = ds.caen2.astype("category")
    if a.sample < 1:
        ds = ds.groupby("year", group_keys=False).sample(frac=a.sample, random_state=0)
    train, val, test = split(ds)
    years = {"train": sorted(map(int, train.year.unique())), "validation": int(val.year.iloc[0]), "test": int(test.year.iloc[0])}
    print(f"train {years['train']} {len(train):,} rows · validation {years['validation']} {len(val):,} · test {years['test']} {len(test):,}")

    print("Tuning logistic regression…", flush=True)
    lr_params, lr_trials = tune_logistic(train, val)
    print("  refitting the best on all training rows…", flush=True)
    lr = models.logistic(lr_params["strength"], lr_params["class_weight"]).fit(train, train.y)
    print("Tuning gradient boosting…", flush=True)
    gb_params, gb_trials, gb = tune_boosting(train, val)

    rng = np.random.default_rng(0)
    scorers = {
        "boosting": lambda d: models.predict(gb, d),
        "logistic": lambda d: models.predict(lr, d),
        "rule": models.rule_score,
        "random": lambda d: rng.random(len(d)),
    }
    probabilistic = {"boosting", "logistic"}
    val_s = {n: f(val) for n, f in scorers.items()}
    test_s = {n: f(test) for n, f in scorers.items()}
    yv, yt = val.y.to_numpy(), test.y.to_numpy()

    results: dict = {"years": years, "rows": {"train": len(train), "validation": len(val), "test": len(test)},
                     "params": {"logistic": lr_params, "boosting": gb_params},
                     "tuning": {"logistic": lr_trials, "boosting": gb_trials}, "validation": {}, "test": {}}
    for name in scorers:
        results["validation"][name] = ev.scores(yv, val_s[name], prob=name in probabilistic)
        r = ev.scores(yt, test_s[name], prob=name in probabilistic)
        thr = ev.best_f1_threshold(yv, val_s[name])  # chosen on validation, applied to test unchanged
        r["f1_val_threshold"] = ev.f1_at(yt, test_s[name], thr)
        results["test"][name] = r

    print("Bootstrap and slices…", flush=True)
    results["bootstrap_test"] = ev.bootstrap(yt, {"boosting": test_s["boosting"], "logistic": test_s["logistic"], "rule": test_s["rule"]})
    size = pd.cut(test.log_employees.pipe(np.expm1), [b[0] for b in ev.SIZE_BANDS] + [ev.SIZE_BANDS[-1][1]],
                  labels=[b[2] for b in ev.SIZE_BANDS])
    results["by_size"] = {n: ev.by_slice(test.assign(size=size), test_s[n], "size").to_dict(orient="records") for n in ("boosting", "logistic")}
    results["reliability"] = {n: ev.reliability(yt, test_s[n]).to_dict(orient="records") for n in probabilistic}
    shap = models.shap_importance(gb, test)
    coef = models.logistic_coefficients(lr)
    results["boosting_shap"] = shap.round(4).to_dict()
    results["logistic_coefficients"] = coef.head(25).round(4).to_dict()
    results["minutes"] = round((time.time() - t0) / 60, 1)
    results["sample"] = a.sample

    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / "metrics.json").write_text(json.dumps(results, indent=2, default=str), encoding="utf-8")
    mdir = DATA / "models"
    mdir.mkdir(parents=True, exist_ok=True)
    joblib.dump(gb, mdir / "boosting.joblib")
    joblib.dump(lr, mdir / "logistic.joblib")
    if not a.no_charts:
        from risk import charts  # matplotlib only when drawing (not in the SageMaker container)

        charts.all_charts(yt, test_s, results, shap, coef)

    show = pd.DataFrame(results["test"]).T[["pr_auc", "roc_auc", "recall_top5pct", "recall_top10pct", "precision_top1pct", "f1_top_k", "brier"]]
    show["f1@val_thr"] = [results["test"][n]["f1_val_threshold"]["f1"] for n in show.index]
    print(f"\nTest year {years['test']} ({len(test):,} companies, {yt.mean():.2%} stop filing):")
    print(show.to_string(float_format=lambda x: f"{x:.4f}"))
    ci = results["bootstrap_test"]
    print(f"Boosting − logistic PR-AUC, 90% interval: {ci['boosting_minus_logistic_pr_auc_90ci'][0]:+.4f} to {ci['boosting_minus_logistic_pr_auc_90ci'][1]:+.4f}")
    print(f"Top boosting drivers: {', '.join(shap.index[:6])}")
    print(f"Wrote {REPORTS / 'metrics.json'} in {results['minutes']} min")


if __name__ == "__main__":
    main()
