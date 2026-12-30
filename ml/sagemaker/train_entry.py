"""
SageMaker training entry point (stock scikit-learn container: no extra packages for the model).

SageMaker copies s3://<bucket>/gold/ to SM_CHANNEL_TRAIN, runs this script, and uploads
SM_MODEL_DIR to s3://<bucket>/models/<job>/output/model.tar.gz. Same split as local
training: all but the newest two label years train, the second newest is the validation
year, the newest is the test. Prints "name=value" lines that the job's metric definitions pick up.

The number of trees comes in as --max_iter, chosen on the validation year by `python -m risk.train`
(reports/metrics.json): the container's scikit-learn predates fit(X_val=...). With --max_iter 0 and a
newer scikit-learn, it is chosen here instead.

Locally (to check it before paying for a job):
    SM_CHANNEL_TRAIN=data/gold SM_MODEL_DIR=data/sm-model PYTHONPATH=src python sagemaker/train_entry.py --max_iter 300
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

import joblib
import pandas as pd

from risk import evaluate as ev, models
from risk.train import split


def main() -> None:
    ap = argparse.ArgumentParser()
    # SageMaker passes hyperparameters as --name value, JSON-encoded.
    ap.add_argument("--max_leaf_nodes", type=json.loads, default=63)
    ap.add_argument("--min_samples_leaf", type=json.loads, default=1000)
    ap.add_argument("--max_iter", type=json.loads, default=0)
    a, _ = ap.parse_known_args()

    src = Path(os.environ.get("SM_CHANNEL_TRAIN", "/opt/ml/input/data/train"))
    out = Path(os.environ.get("SM_MODEL_DIR", "/opt/ml/model"))
    ds = pd.read_parquet(src / "dataset.parquet")
    ds["caen2"] = ds.caen2.astype("category")
    train, val, test = split(ds)
    print(f"train {len(train):,} / validation {len(val):,} / test {len(test):,}", flush=True)

    m = models.fit_boosting(train, None if a.max_iter else val, max_leaf_nodes=a.max_leaf_nodes,
                            min_samples_leaf=a.min_samples_leaf, max_iter=a.max_iter or None)
    val_r = ev.scores(val.y.to_numpy(), models.predict(m, val))
    test_r = ev.scores(test.y.to_numpy(), models.predict(m, test))
    for k in ("pr_auc",):
        print(f"val_{k}={val_r[k]:.6f}")
    for k in ("pr_auc", "roc_auc", "recall_top10pct", "f1_top_k", "brier"):
        print(f"test_{k}={test_r[k]:.6f}")

    out.mkdir(parents=True, exist_ok=True)
    joblib.dump(m, out / "model.joblib")
    (out / "metrics.json").write_text(json.dumps({
        "params": m.params, "industry_rates": m.rates, "overall_rate": m.prior,
        "validation": val_r, "test": test_r,
        "years": {"train": sorted(map(int, train.year.unique())), "validation": int(val.year.iloc[0]), "test": int(test.year.iloc[0])},
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
