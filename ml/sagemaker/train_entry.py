"""
SageMaker training entry point (scikit-learn container; LightGBM from requirements.txt).

SageMaker copies s3://<bucket>/gold/ to SM_CHANNEL_TRAIN, runs this script, and uploads
SM_MODEL_DIR to s3://<bucket>/models/<job>/output/model.tar.gz. Same split as local
training: all but the newest two label years train, the second newest stops early, the
newest is the test. Prints "name=value" lines that the job's metric definitions pick up.

Locally (to check it before paying for a job):
    SM_CHANNEL_TRAIN=data/gold SM_MODEL_DIR=data/sm-model PYTHONPATH=src python sagemaker/train_entry.py --num_leaves 15
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

import pandas as pd

from risk import evaluate as ev, models
from risk.train import split


def main() -> None:
    ap = argparse.ArgumentParser()
    # SageMaker passes hyperparameters as --name value, JSON-encoded.
    ap.add_argument("--num_leaves", type=json.loads, default=15)
    ap.add_argument("--min_child_samples", type=json.loads, default=1000)
    a, _ = ap.parse_known_args()

    src = Path(os.environ.get("SM_CHANNEL_TRAIN", "/opt/ml/input/data/train"))
    out = Path(os.environ.get("SM_MODEL_DIR", "/opt/ml/model"))
    ds = pd.read_parquet(src / "dataset.parquet")
    ds["caen2"] = ds.caen2.astype("category")
    train, val, test = split(ds)
    print(f"train {len(train):,} / validation {len(val):,} / test {len(test):,}", flush=True)

    m = models.fit_lightgbm(models.lightgbm(num_leaves=a.num_leaves, min_child_samples=a.min_child_samples), train, val)
    val_r = ev.scores(val.y.to_numpy(), models.predict(m, val))
    test_r = ev.scores(test.y.to_numpy(), models.predict(m, test))
    for k in ("pr_auc",):
        print(f"val_{k}={val_r[k]:.6f}")
    for k in ("pr_auc", "roc_auc", "recall_top10pct", "f1_top_k", "brier"):
        print(f"test_{k}={test_r[k]:.6f}")

    out.mkdir(parents=True, exist_ok=True)
    m.booster_.save_model(str(out / "lightgbm.txt"))
    (out / "metrics.json").write_text(json.dumps({
        "params": {"num_leaves": a.num_leaves, "min_child_samples": a.min_child_samples, "trees": int(m.best_iteration_)},
        "validation": val_r, "test": test_r,
        "years": {"train": sorted(map(int, train.year.unique())), "validation": int(val.year.iloc[0]), "test": int(test.year.iloc[0])},
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
