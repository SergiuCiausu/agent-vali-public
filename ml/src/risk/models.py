"""
The models, all fitted on the same features.

- rule: a hand-written score (negative equity, losses, falling sales, no staff), the
  kind of check an analyst does by eye. A model has to beat this, not only random.
- logistic regression (scikit-learn): imputed + standardised numbers, one-hot industry,
  L2 penalty. Its strength and the class weighting are tuned on the validation year.
- LightGBM: gradient-boosted trees on the raw features, industry as a native category,
  early stopping on the validation year.
"""
from __future__ import annotations

import inspect

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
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


LGB_BASE = dict(objective="binary", learning_rate=0.05, n_estimators=2000, subsample=0.8, subsample_freq=1,
                colsample_bytree=0.8, reg_lambda=1.0, verbose=-1, n_jobs=-1, random_state=0)


def lightgbm(**params) -> lgb.LGBMClassifier:
    return lgb.LGBMClassifier(**{**LGB_BASE, **params})


def fit_lightgbm(model: lgb.LGBMClassifier, train: pd.DataFrame, val: pd.DataFrame) -> lgb.LGBMClassifier:
    # LightGBM 4.7 renamed eval_set to eval_X / eval_y; older versions only know eval_set.
    if "eval_X" in inspect.signature(lgb.LGBMClassifier.fit).parameters:
        evals = {"eval_X": (val[FEATURES],), "eval_y": (val.y,)}
    else:
        evals = {"eval_set": [(val[FEATURES], val.y)]}
    model.fit(train[FEATURES], train.y, eval_metric="average_precision", categorical_feature=CATEGORICAL,
              callbacks=[lgb.early_stopping(100, verbose=False)], **evals)
    return model


def predict(model, d: pd.DataFrame) -> np.ndarray:
    return model.predict_proba(d[FEATURES])[:, 1]


def shap_importance(model: lgb.LGBMClassifier, d: pd.DataFrame, n: int = 20000, seed: int = 0) -> pd.Series:
    """Mean |SHAP| per feature (LightGBM's own TreeSHAP, pred_contrib), on a sample."""
    s = d.sample(min(n, len(d)), random_state=seed)
    contrib = model.predict(s[FEATURES], pred_contrib=True)
    return pd.Series(np.abs(contrib[:, :-1]).mean(0), index=FEATURES).sort_values(ascending=False)


def logistic_coefficients(model: Pipeline) -> pd.Series:
    """Standardised coefficients (the change in log-odds for one standard deviation)."""
    names = model.named_steps["pre"].get_feature_names_out()
    return pd.Series(model.named_steps["lr"].coef_[0], index=names).sort_values(key=np.abs, ascending=False)
