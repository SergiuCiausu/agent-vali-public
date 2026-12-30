"""
Bronze → gold: features and labels for every year t that has t+1 and t+2 (the label) and t-2
(the oldest feature), plus the label report.

    python -m risk.gold

Writes data/gold/dataset.parquet, reports/labels.json, and data/score/year=<newest>/features.csv:
the newest year's active companies with their features and no label, for the deployed model
to score (SageMaker Batch Transform reads it: no header, columns cui + FEATURES).
"""
from __future__ import annotations

import json
import sys

from risk import data
from risk.features import FEATURES, build_dataset, scoring_rows
from risk.labels import label_report
from risk.paths import GOLD, REPORTS, SCORE


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    filings = data.load()
    years = sorted(filings.year.unique())
    rates = label_report(filings)
    print("Label by year: miss_next = no filing in t+1; back_share = of those, filed again in t+2; label = missing both:")
    print(rates.to_string(index=False, float_format=lambda x: f"{x:.3f}"))

    label_years = [t for t in years if t + 2 in years and t - 2 in years]
    ds = build_dataset(filings, label_years)
    GOLD.mkdir(parents=True, exist_ok=True)
    ds.to_parquet(GOLD / "dataset.parquet", index=False)
    print(f"\n{len(ds):,} rows ({', '.join(map(str, label_years))}) -> {GOLD / 'dataset.parquet'}")

    newest = int(years[-1])
    sc = scoring_rows(filings, newest)
    out = SCORE / f"year={newest}"
    out.mkdir(parents=True, exist_ok=True)
    sc[["cui"] + FEATURES].to_csv(out / "features.csv", header=False, index=False, float_format="%.17g")
    print(f"{len(sc):,} active companies of {newest} to score -> {out / 'features.csv'}")

    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / "labels.json").write_text(json.dumps({
        "filings_per_year": {int(y): int(n) for y, n in filings.groupby("year").size().items()},
        "by_year": rates.to_dict(orient="records"),
        "dataset_years": [int(y) for y in label_years],
        "dataset_rows": int(len(ds)),
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
