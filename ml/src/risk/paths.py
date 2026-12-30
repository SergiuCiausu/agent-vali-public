"""Where the data lives. RISK_DATA and RISK_REPORTS override the defaults (the Airflow container sets them)."""
from __future__ import annotations

import os
from pathlib import Path

ML = Path(__file__).resolve().parents[2]
DATA = Path(os.environ.get("RISK_DATA", ML / "data"))
RAW = DATA / "raw"          # the original .txt files from data.gov.ro
BRONZE = DATA / "bronze"    # one parquet per fiscal year: bronze/year=2024/filings.parquet
GOLD = DATA / "gold"        # features + labels: gold/dataset.parquet
SCORE = DATA / "score"      # the newest year's features, no label: score/year=2025/features.csv (Batch Transform input)
CHECKS = DATA / "checks"    # the ANAF label sample
REPORTS = Path(os.environ.get("RISK_REPORTS", ML / "reports"))  # metrics and charts (ml/reports is committed)
