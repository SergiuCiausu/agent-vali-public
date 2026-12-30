# Which Romanian companies stop filing?

A model that reads a company's balance sheet and estimates whether it will **stop filing
for the next two years**: it closes, is struck off, or goes dormant. Built on 8.1M public
balance sheets from Romania's Ministry of Finance (2016–2025), with logistic regression and
LightGBM compared head to head, and a pipeline for AWS (S3, Athena, SageMaker, Model Registry)
run by Airflow.

![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![pandas](https://img.shields.io/badge/pandas-150458?logo=pandas&logoColor=white)
![NumPy](https://img.shields.io/badge/NumPy-013243?logo=numpy&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-F7931E?logo=scikitlearn&logoColor=white)
![LightGBM](https://img.shields.io/badge/LightGBM-2a6f97)
![AWS](https://img.shields.io/badge/AWS-S3_·_Athena_·_SageMaker-232F3E)
![Airflow](https://img.shields.io/badge/Airflow-017CEE?logo=apacheairflow&logoColor=white)

## Results (test year 2023, 710,052 companies, 4.35% stop filing)

| | PR-AUC | ROC-AUC | Recall, riskiest 10% | Precision, riskiest 1% | F1* | Brier |
|---|---|---|---|---|---|---|
| **LightGBM** | **0.160** | **0.776** | **36.1%** | **32.4%** | **0.219** | **0.0391** |
| Logistic regression | 0.122 | 0.744 | 30.7% | 23.3% | 0.187 | 0.0400 |
| Hand-written rule | 0.082 | 0.681 | 23.1% | 13.3% | 0.136 | — |
| Random | 0.044 | 0.501 | 10.0% | 4.4% | 0.083 | — |

<sub>*F1 at the threshold that was best on the 2022 validation year, applied unchanged to 2023.
Trained on 2018–2021 (2.32M rows), tuned on 2022, tested once on 2023.</sub>

- **LightGBM beats logistic regression** by 0.035–0.040 PR-AUC (paired bootstrap, 90%
  interval), and both beat the rule an analyst would write. In the riskiest 1%, one company
  in three stops filing, against one in 23 on average.
- **The probabilities are usable as they are.** Both models sit close to the diagonal on the
  reliability chart, without any recalibration; LightGBM has the lower Brier score.
- **It works better on larger companies.** For 50+ staff, the model concentrates closures 13×
  above the base rate (PR-AUC 0.13 vs a 1% rate); for companies with no staff, 2.7×.

<p>
<img src="reports/pr_curves.png" width="49%" alt="Precision-recall curves: LightGBM above logistic regression above the rule, all above random">
<img src="reports/calibration.png" width="40%" alt="Reliability chart: predicted vs observed closure rate by decile, both models near the diagonal">
</p>

## Live demo

[`demo/`](demo) is a page that runs both models in the browser: load a 2023 test company (or type a
balance sheet), see the predicted chance, the two models side by side and the TreeSHAP reasons. On
load it scores 10,000 held-out test companies and checks itself against Python: the same
predictions from the raw balance sheets (largest gap ~1e-12), the same SHAP values as LightGBM's
own, and the test metrics recomputed live.

```bash
python -m risk.demo                      # writes demo/model.json and demo/sample.json (no CUIs, no names)
python -m http.server -d demo 8000       # then http://localhost:8000
```

One detail it surfaced: numpy's `log1p` and the browser's `Math.log1p` can differ in the last bit,
and LightGBM puts split thresholds exactly on training values, so that one bit sent some companies
down the other branch. The page computes `log1p` correctly rounded (double-double), which
agrees with numpy on this data.

## Things that turned out to matter

**The first label was noisy.** "No filing next year" looked like the obvious target. Then
measured: 23–42% of those companies file again the year after (late filings, a skipped
year). The label now needs two missing years in a row, which costs one year of data at
each end and removes most of the noise.

**Checking the label against a second source.** For 2,000 companies of each label, ANAF (the
tax authority) says today:

| Status today | Labelled "stopped" | Labelled "still filing" |
|---|---|---|
| Struck off | 51.4% | 4.9% |
| Declared inactive | 36.9% | 4.3% |
| Dissolution / liquidation | 1.6% | 0.2% |
| Registered, active | 10.2% | 90.8% |

So 90% of the positives really are gone or dormant. ANAF's status is today's, so it is only
used for this check: as a feature it would leak the future.

**Splitting by time.** A random split would let 2023 companies train a model tested on
2021, and the economy changes year to year (the positive rate moves between 4.2% and 6.7%).
A test checks that no feature of year t changes when years t+1 and t+2 are altered.

**What drives the score.** LightGBM leans on the share of fixed assets (companies with
machinery and buildings rarely just vanish), the change in turnover, the industry, the
margin and whether the company filed two years back. Logistic regression's coefficients
point the same way, with one lesson: "negative equity" gets a *negative* coefficient
because it overlaps with equity itself, so the coefficients of correlated features can't
be read one at a time. SHAP on the trees doesn't have that problem.

<img src="reports/drivers.png" width="90%" alt="LightGBM mean absolute SHAP per feature next to logistic regression coefficients">

## How it runs

```
data.gov.ro ──▶ raw/*.txt ──▶ bronze/year=…/filings.parquet ──▶ gold/dataset.parquet ──▶ models + reports
 (risk.data)                          (risk.data)                    (risk.gold)              (risk.train)
                                          │                               │
                                          └──────── S3 ◀──────────────────┘   (risk.aws upload)
                                                    │
                                         Athena (sql/)   SageMaker training job ──▶ Model Registry
                                                         (sagemaker/train_entry.py)   (risk.aws register)
Airflow (airflow/dags/risk_pipeline.py) runs the whole chain monthly.
```

| Folder | What's in it |
|---|---|
| [`src/risk`](src/risk) | `data` download + bronze, `labels`, `features`, `gold`, `models`, `evaluate`, `train`, `charts`, `anaf_check`, `aws` |
| [`tests`](tests) | labels, the leakage test, features, the parser, metrics, both models (11 tests) |
| [`sql`](sql) | Athena tables (partition projection) and four analysis queries |
| [`sagemaker`](sagemaker) | the training job's entry point and its requirements |
| [`airflow`](airflow) | the DAG, its Docker image and compose file |
| [`reports`](reports) | the metrics, the label report and the charts above |
| [`demo`](demo) | the live demo page, its browser engine (`engine.js`) and the hit/miss explanations (`verdict.js`) |
| [`PLAN.md`](PLAN.md) | the plan, with what changed along the way |

## Running it

```bash
cd ml
python -m venv .venv && .venv/Scripts/activate      # or source .venv/bin/activate
pip install -r requirements.txt
export PYTHONPATH=src                                # PowerShell: $env:PYTHONPATH="src"

python -m risk.data          # ~730 MB download from data.gov.ro, once
python -m risk.gold          # features + labels, ~3 min
python -m risk.train         # tuning, evaluation, charts, ~9 min on a 24-thread PC
python -m risk.anaf_check    # optional: the label check (~1 min of ANAF calls)
pytest
```

**On AWS** (needs `pip install -r requirements-aws.txt` and an AWS CLI login):

```bash
export RISK_BUCKET=<bucket> RISK_SAGEMAKER_ROLE=<role arn>
python -m risk.aws upload                  # bronze + gold to S3
python -m risk.aws train --wait            # SageMaker training job (ml.m5.large)
python -m risk.aws register <job name>     # Model Registry, pending approval
```

**With Airflow:** `cd airflow && docker compose up`, then http://localhost:8080. Without
`RISK_BUCKET` in `airflow/.env`, the DAG runs only the local half.

## Data and limits

- Source: Ministerul Finanțelor, "Situații financiare" datasets on [data.gov.ro](https://data.gov.ro),
  open licence OGL-ROU 1.0. Company status: ANAF's public VAT-payer API.
- Companies that file a statement of inactivity instead of a balance sheet look the same as
  closed ones here; for a supplier extending credit, both are a risk.
- The 2025 file is the newest. If late 2025 filings are added later, a few 2023 "positives"
  may turn out to be late filers; the ANAF check above is the safeguard.
- No company names in the outputs, on purpose.
