"""The README's charts, from the test year. matplotlib, no seaborn."""
from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from sklearn.metrics import precision_recall_curve  # noqa: E402

from risk.paths import REPORTS  # noqa: E402

COLORS = {"boosting": "#2a6f97", "logistic": "#c8553d", "rule": "#7a7a7a", "random": "#bbbbbb"}
LABELS = {"boosting": "Gradient boosting", "logistic": "Logistic regression", "rule": "Hand-written rule", "random": "Random"}


def _style(ax, title: str) -> None:
    ax.set_title(title, loc="left", fontsize=11, fontweight="bold")
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(alpha=0.25)


def pr_curves(y: np.ndarray, s: dict[str, np.ndarray], results: dict) -> None:
    fig, ax = plt.subplots(figsize=(6.4, 4.4), dpi=150)
    for name in ("boosting", "logistic", "rule"):
        p, r, _ = precision_recall_curve(y, s[name])
        ax.plot(r, p, color=COLORS[name], lw=1.8, label=f"{LABELS[name]} (PR-AUC {results['test'][name]['pr_auc']:.3f})")
    ax.axhline(y.mean(), color=COLORS["random"], ls="--", lw=1, label=f"Random ({y.mean():.3f})")
    ax.set(xlabel="Recall: share of closures caught", ylabel="Precision: share of flagged that close", ylim=(0, 1))
    _style(ax, f"Precision–recall, test year {results['years']['test']}")
    ax.legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(REPORTS / "pr_curves.png")
    plt.close(fig)


def calibration(results: dict) -> None:
    fig, ax = plt.subplots(figsize=(4.8, 4.4), dpi=150)
    top = 0
    for name in ("logistic", "boosting"):
        rel = pd.DataFrame(results["reliability"][name])
        ax.plot(rel.predicted, rel.observed, "o-", color=COLORS[name], ms=4, label=f"{LABELS[name]} (Brier {results['test'][name]['brier']:.4f})")
        top = max(top, rel.predicted.max(), rel.observed.max())
    ax.plot([0, top], [0, top], color="#999", ls=":", lw=1)
    ax.set(xlabel="Predicted probability (decile mean)", ylabel="Observed share that stopped filing")
    _style(ax, "Are the probabilities right?")
    ax.legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(REPORTS / "calibration.png")
    plt.close(fig)


def drivers(shap: pd.Series, coef: pd.Series) -> None:
    fig, (a, b) = plt.subplots(1, 2, figsize=(11, 4.8), dpi=150)
    s = shap.head(12)[::-1]
    a.barh(s.index, s.values, color=COLORS["boosting"])
    a.set_xlabel("mean |SHAP| (log-odds)")
    _style(a, "Gradient boosting: what moves the score")
    c = coef[~coef.index.str.startswith("cat__")].head(12)[::-1]
    names = [i.replace("num__", "").replace("missingindicator_", "missing: ") for i in c.index]
    b.barh(names, c.values, color=[COLORS["logistic"] if v > 0 else "#6c9a8b" for v in c.values])
    b.axvline(0, color="#999", lw=0.8)
    b.set_xlabel("per standard deviation; + = more risk")
    _style(b, "Logistic regression: coefficients")
    fig.tight_layout()
    fig.savefig(REPORTS / "drivers.png")
    plt.close(fig)


def all_charts(y, s, results, shap, coef) -> None:
    REPORTS.mkdir(parents=True, exist_ok=True)
    pr_curves(y, s, results)
    calibration(results)
    drivers(shap, coef)
