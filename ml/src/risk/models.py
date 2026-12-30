"""
The models, all fitted on the same features.

- rule: a hand-written score (negative equity, losses, falling sales, no staff), the
  kind of check an analyst does by eye. A model has to beat this, not only random.
- logistic regression (scikit-learn): imputed + standardised numbers, one-hot industry,
  L2 penalty. Its strength and the class weighting are tuned on the validation year.
- gradient boosting (scikit-learn's HistGradientBoostingClassifier): trees on the raw
  features, missing values handled natively, the number of trees chosen on the validation
  year. The industry enters as its closure rate in the training years (smoothed towards the
  overall rate), so every input is a number: shap's TreeExplainer can check the explanations
  and the browser demo walks plain numeric splits. For a yes/no target, ordering categories
  by their rate is what a native categorical split does anyway.
"""
from __future__ import annotations

import inspect
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from risk.features import CATEGORICAL, FEATURES, NUMERIC


def rule_score(d: pd.DataFrame) -> np.ndarray:
    """Points for warning signs; small companies first within a tie."""
    pts = (2 * d.equity_negative + d.loss + d.loss_two_years + 2 * d.turnover_halved
           + d.no_employees + (1 - d.had_prev) + d.paid_capital_min)
    return pts.to_numpy(float) - 0.01 * d.slog_turnover.to_numpy(float) / 20


def _logreg(strength: float, class_weight) -> LogisticRegression:
    """
    scikit-learn 1.10 names the penalty strength `alpha` (C, its inverse, is deprecated);
    older versions, like the one in SageMaker's container, only have C.
    """
    if "alpha" in inspect.signature(LogisticRegression).parameters:
        return LogisticRegression(alpha=strength, class_weight=class_weight, max_iter=500)
    return LogisticRegression(C=1 / strength, class_weight=class_weight, max_iter=500)


def logistic(strength: float = 1.0, class_weight=None) -> Pipeline:
    pre = ColumnTransformer([
        ("num", make_pipeline(SimpleImputer(strategy="median", add_indicator=True), StandardScaler()), NUMERIC),
        ("cat", OneHotEncoder(handle_unknown="infrequent_if_exist", min_frequency=200), CATEGORICAL),
    ])
    return Pipeline([("pre", pre), ("lr", _logreg(strength, class_weight))])


GB_BASE = dict(learning_rate=0.05, l2_regularization=1.0, max_bins=255, random_state=0)
RATE_SMOOTHING = 200  # a division's rate counts as this many companies at the overall rate


def industry_rates(train: pd.DataFrame) -> tuple[dict[str, float], float]:
    """Closure rate per CAEN division in the training rows, smoothed: (pos + m·prior) / (n + m)."""
    prior = float(train.y.mean())
    g = train.groupby(train.caen2.astype(str), observed=True).y.agg(["sum", "count"])
    rates = (g["sum"] + RATE_SMOOTHING * prior) / (g["count"] + RATE_SMOOTHING)
    return {str(k): float(v) for k, v in rates.items()}, prior


@dataclass
class Boosting:
    """The fitted trees plus the industry table they need; what gets saved and deployed."""
    model: HistGradientBoostingClassifier
    rates: dict[str, float]
    prior: float
    params: dict = field(default_factory=dict)

    def matrix(self, d: pd.DataFrame) -> pd.DataFrame:
        x = d[NUMERIC].astype("float64")
        return x.assign(caen2=d.caen2.astype(str).map(self.rates).fillna(self.prior).astype("float64").to_numpy())

    def predict_proba(self, d: pd.DataFrame) -> np.ndarray:
        return self.model.predict_proba(self.matrix(d))

    @property
    def trees(self) -> int:
        return int(self.model.n_iter_)


def boosting(max_leaf_nodes: int = 31, min_samples_leaf: int = 100, max_iter: int = 3000, **kw) -> HistGradientBoostingClassifier:
    return HistGradientBoostingClassifier(**{**GB_BASE, "max_leaf_nodes": max_leaf_nodes,
                                             "min_samples_leaf": min_samples_leaf, "max_iter": max_iter, **kw})


def fit_boosting(train: pd.DataFrame, val: pd.DataFrame | None = None, *, max_leaf_nodes: int = 31,
                 min_samples_leaf: int = 100, max_iter: int | None = None) -> Boosting:
    """
    With `val`: grow trees while the validation log loss improves (stop after 50 without), then
    refit with the best count, so the saved model is exactly the best one. With `max_iter`
    instead: that many trees, no validation (SageMaker's container predates fit(X_val=...)).
    """
    rates, prior = industry_rates(train)
    b = Boosting(None, rates, prior, {"max_leaf_nodes": max_leaf_nodes, "min_samples_leaf": min_samples_leaf})
    X, y = b.matrix(train), train.y.to_numpy()
    if max_iter is None:
        if val is None:
            raise ValueError("give val (to choose the number of trees) or max_iter")
        probe = boosting(max_leaf_nodes, min_samples_leaf, early_stopping=True, scoring="loss", n_iter_no_change=50)
        probe.fit(X, y, X_val=b.matrix(val), y_val=val.y.to_numpy())
        max_iter = max(1, int(np.argmax(probe.validation_score_)))  # score i = after i trees
    b.model = boosting(max_leaf_nodes, min_samples_leaf, max_iter=max_iter, early_stopping=False).fit(X, y)
    b.params["trees"] = b.trees
    return b


def predict(model, d: pd.DataFrame) -> np.ndarray:
    if isinstance(model, Boosting):
        return model.predict_proba(d)[:, 1]
    return model.predict_proba(d[FEATURES])[:, 1]


def shap_values(b: Boosting, d: pd.DataFrame) -> tuple[np.ndarray, float]:
    """Path-dependent TreeSHAP from the shap library (log-odds): (values per feature, expected value)."""
    import shap  # only for explanations; not needed to train or score

    e = shap.TreeExplainer(b.model)
    v = np.asarray(e.shap_values(b.matrix(d)))
    ev_ = np.asarray(e.expected_value).reshape(-1)[0]
    return v, float(ev_)


def shap_importance(b: Boosting, d: pd.DataFrame, n: int = 20000, seed: int = 0) -> pd.Series:
    """Mean |SHAP| per feature on a sample."""
    s = d.sample(min(n, len(d)), random_state=seed)
    v, _ = shap_values(b, s)
    return pd.Series(np.abs(v).mean(0), index=FEATURES).sort_values(ascending=False)


def logistic_coefficients(model: Pipeline) -> pd.Series:
    """Standardised coefficients (the change in log-odds for one standard deviation)."""
    names = model.named_steps["pre"].get_feature_names_out()
    return pd.Series(model.named_steps["lr"].coef_[0], index=names).sort_values(key=np.abs, ascending=False)
