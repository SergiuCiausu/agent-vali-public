"""
Inference entry point for SageMaker's scikit-learn container (Batch Transform, or an endpoint).

The container calls model_fn once, then input_fn → predict_fn → output_fn for each mini-batch.
Input: CSV lines without a header, `cui,<FEATURES…>` (data/score/year=…/features.csv, written
by `python -m risk.gold`; caen2 is the 2-digit CAEN division, an empty field is missing).
Output: one `cui,probability` line per input line, in the same order.

Locally, on the first lines of the scoring file:
    PYTHONPATH=src:sagemaker python -c "import serve; ..."   (tests/test_pipeline.py does this)
"""
from __future__ import annotations

import io
import os

import joblib
import pandas as pd

from risk import models
from risk.features import FEATURES

COLUMNS = ["cui"] + FEATURES


def model_fn(model_dir: str) -> models.Boosting:
    return joblib.load(os.path.join(model_dir, "model.joblib"))


def input_fn(body, content_type: str = "text/csv") -> pd.DataFrame:
    if content_type != "text/csv":
        raise ValueError(f"expected text/csv, got {content_type}")
    text = body.decode("utf-8") if isinstance(body, (bytes, bytearray)) else body
    return pd.read_csv(io.StringIO(text), header=None, names=COLUMNS, dtype={"cui": str, "caen2": str},
                       keep_default_na=False, na_values=[""])


def predict_fn(d: pd.DataFrame, model: models.Boosting) -> pd.DataFrame:
    return pd.DataFrame({"cui": d.cui, "p": models.predict(model, d)})


def output_fn(pred: pd.DataFrame, accept: str = "text/csv"):
    return pred.to_csv(header=False, index=False, float_format="%.6f"), "text/csv"
