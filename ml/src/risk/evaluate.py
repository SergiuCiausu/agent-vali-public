"""
Metrics for a risk ranking. Positives are a few percent, so accuracy says nothing
(predicting "nobody closes" is 95% accurate). What we report:

- PR-AUC (average precision), next to the positive rate, which is what random scores.
- ROC-AUC, for comparison with other papers.
- recall in the riskiest 5% / 10%, precision in the riskiest 1%.
- F1 at a threshold chosen on the validation year and applied unchanged to the test year,
  and F1 when the riskiest k companies are called positive (k = the expected number).
- Brier score and a reliability table: are the probabilities right, not only the order?
- bootstrap 90% intervals, so "A beats B" isn't noise.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score, brier_score_loss, precision_recall_curve, roc_auc_score


def top_share(y: np.ndarray, s: np.ndarray, share: float) -> tuple[float, float]:
    """(recall, precision) when the riskiest `share` of companies are flagged. Ties broken by order."""
    k = max(1, int(round(len(y) * share)))
    idx = np.argpartition(-s, k - 1)[:k]
    hits = y[idx].sum()
    return float(hits / max(1, y.sum())), float(hits / k)


def f1_at(y: np.ndarray, s: np.ndarray, threshold: float) -> dict:
    pred = s >= threshold
    tp = float((pred & (y == 1)).sum())
    prec = tp / pred.sum() if pred.sum() else 0.0
    rec = tp / y.sum() if y.sum() else 0.0
    return {"threshold": float(threshold), "precision": prec, "recall": rec,
            "f1": 2 * prec * rec / (prec + rec) if prec + rec else 0.0, "flagged_share": float(pred.mean())}


def best_f1_threshold(y: np.ndarray, s: np.ndarray) -> float:
    p, r, t = precision_recall_curve(y, s)
    f1 = np.where(p + r > 0, 2 * p * r / np.maximum(p + r, 1e-12), 0)[:-1]
    return float(t[int(np.argmax(f1))])


def f1_top_k(y: np.ndarray, s: np.ndarray, k: int) -> float:
    """F1 when the riskiest k are called positive: precision h/k, recall h/P, so F1 = 2h / (k + P)."""
    k = min(k, len(y))
    hits = y[np.argpartition(-s, k - 1)[:k]].sum()
    return float(2 * hits / (k + y.sum()))


def scores(y: np.ndarray, s: np.ndarray, prob: bool = True) -> dict:
    y = np.asarray(y, dtype=int)
    s = np.asarray(s, dtype=float)
    r = {"companies": int(len(y)), "positives": int(y.sum()), "rate": float(y.mean()),
         "pr_auc": float(average_precision_score(y, s)), "roc_auc": float(roc_auc_score(y, s))}
    for share in (0.05, 0.10):
        r[f"recall_top{int(share * 100)}pct"] = top_share(y, s, share)[0]
    r["precision_top1pct"] = top_share(y, s, 0.01)[1]
    r["f1_top_k"] = f1_top_k(y, s, int(y.sum()))
    if prob:
        r["brier"] = float(brier_score_loss(y, np.clip(s, 0, 1)))
    return r


def reliability(y: np.ndarray, p: np.ndarray, bins: int = 10) -> pd.DataFrame:
    """Mean predicted vs observed rate in deciles of the prediction."""
    d = pd.DataFrame({"y": y, "p": p})
    d["bin"] = pd.qcut(d.p.rank(method="first"), bins, labels=False)
    return d.groupby("bin").agg(predicted=("p", "mean"), observed=("y", "mean"), n=("y", "size")).reset_index()


def bootstrap(y: np.ndarray, scorers: dict[str, np.ndarray], reps: int = 200, seed: int = 0) -> dict:
    """
    90% intervals for PR-AUC of each scorer and for the difference between the first two,
    resampling companies (the same resample for every scorer, so the difference is paired).
    """
    rng = np.random.default_rng(seed)
    names = list(scorers)
    vals = {n: [] for n in names}
    diff = []
    n = len(y)
    for _ in range(reps):
        i = rng.integers(0, n, n)
        a = {name: average_precision_score(y[i], scorers[name][i]) for name in names}
        for name in names:
            vals[name].append(a[name])
        if len(names) >= 2:
            diff.append(a[names[0]] - a[names[1]])
    q = lambda v: [float(np.quantile(v, 0.05)), float(np.quantile(v, 0.95))]
    out = {f"{name}_pr_auc_90ci": q(v) for name, v in vals.items()}
    if diff:
        out[f"{names[0]}_minus_{names[1]}_pr_auc_90ci"] = q(diff)
    return out


SIZE_BANDS = [(-1, 0, "no staff"), (0, 9, "1-9 staff"), (9, 49, "10-49 staff"), (49, 1e12, "50+ staff")]


def by_slice(ds: pd.DataFrame, s: np.ndarray, column: str) -> pd.DataFrame:
    rows = []
    for key, g in ds.assign(_s=s).groupby(column, observed=True):
        if g.y.sum() >= 20 and g.y.sum() < len(g):
            rows.append({column: key, "companies": len(g), "rate": g.y.mean(),
                         "pr_auc": average_precision_score(g.y, g._s), "lift": average_precision_score(g.y, g._s) / g.y.mean()})
    return pd.DataFrame(rows)
