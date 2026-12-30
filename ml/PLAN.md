# Plan: which Romanian companies stop filing?

The public ML project next to Agent Vali: only open data, no client data. Agent Vali had a
lead-scoring model trained on a company's 66 clients (removed 30 Dec 2026): too few to compare models
properly and private anyway. This project asks a related question that public data can
answer at scale, and that matters to any business selling to companies on credit (an
energy supplier billing B2B customers, for one).

**Status, 29 Dec 2026:** steps 1–5 done and in this folder, results in [README.md](README.md).
The AWS code (step 6) and the Airflow DAG (step 7) are written and tested locally; they run
on AWS once the account exists. Step 8 (screenshots, video) comes after.

## 1. Data

- **MFP balance sheets** (data.gov.ro, open licence OGL-ROU 1.0), fiscal years 2016–2025:
  about 8.1M filings, each with CUI, CAEN code and 20 indicators (assets, debts, equity,
  turnover, profit or loss, employees…). Two files a year: full/short and abridged forms.
- **ANAF's public API** (company status today: struck off, inactive, registered), used only
  to check the label, never as a feature (it's today's status, so it would leak the future).

## 2. Target

A company **active in year t** (turnover > 0 or staff > 0) that files **no balance sheet for
t+1 and t+2**.

*Changed during the build:* the plan started with "no filing in t+1". Measuring it showed
23–42% of those companies file again in t+2 (late or skipped filings), so the label now
needs two missing years. It's 4.2–6.7% of active companies a year, ~30k positives a year.

## 3. Split, by time

| | Label years t | Rows |
|---|---|---|
| Train | 2018–2021 | 2.32M |
| Validation (tuning, early stopping, F1 threshold) | 2022 | 688k |
| Test (once, at the end) | 2023 | 710k |

Features use years t, t-1 and t-2 only. A test changes year t+1 and t+2 and checks no
feature of year t moves.

## 4. Checking the label

2,000 positives and 2,000 negatives of the test year, looked up at ANAF. Expected: positives
are mostly struck off or inactive, negatives mostly not. *Result:* 90% vs 9%.

## 5. Features (pandas + NumPy)

25 numbers and the industry: size (signed log of turnover, assets, equity, debts, cash;
staff), health (negative equity, loss, margin, debt ratio, cash/debts, receivable and
inventory days, fixed-asset share, expense ratio, minimum capital, no staff), trend (filed
t-1, filed t-2, change in turnover, staff and equity, loss two years running, turnover
halved), form (full or abridged), CAEN division.

## 6. Models

| | |
|---|---|
| Random | the floor |
| Hand-written rule | points for warning signs, as an analyst would check |
| Logistic regression | scikit-learn, imputed + standardised + one-hot industry; penalty × class weight tuned |
| LightGBM | native industry category; leaves × min child samples tuned, early stopping |

## 7. Evaluation

PR-AUC next to the base rate, ROC-AUC, recall in the riskiest 5/10%, precision in the
riskiest 1%, F1 at a threshold picked on validation and at the top k, Brier score and a
reliability chart, paired bootstrap 90% intervals, results by company size, SHAP vs
coefficients.

## 8. AWS, Stage 1

| Step | What | Status |
|---|---|---|
| 1 | Account: budgets at $10 / $25, MFA, Identity Center user, eu-central-1 | owner |
| 2 | S3: `raw/`, `bronze/year=…/`, `gold/`, `models/` (`python -m risk.aws upload`) | code ready |
| 3 | Glue catalog + Athena: [`sql/`](sql) (partition projection, four queries) | code ready |
| 4 | SageMaker training job, scikit-learn container + LightGBM ([`sagemaker/`](sagemaker)) | tested locally in a Python 3.10 / scikit-learn 1.4 container |
| 5 | Model Registry group `ro-company-risk`, metrics attached, manual approval | code ready |
| 6 | Airflow DAG in Docker ([`airflow/`](airflow)) | image builds, DAG loads; the AWS half skips until configured |

Cost: a few dollars inside the free credits. The SageMaker training image is looked up with
the SageMaker SDK (or set in `RISK_TRAINING_IMAGE`) rather than hard-coded: check the current
scikit-learn image before the first job.

## 9. Order

1. ~~Download 2016–2025, bronze parquet~~
2. ~~Label, late-filer measurement, ANAF check~~
3. ~~Features and tests (leakage test included)~~
4. ~~Baselines, logistic regression, LightGBM, tuning~~
5. ~~Evaluation, charts, README~~
6. AWS steps 1–5 (needs the account)
7. Airflow DAG end to end against AWS
8. Screenshots with account IDs hidden, a 3-minute video, CV lines

## 10. What stays out

No company names in the outputs: a public "these firms will close" list could hurt real
businesses. The README shows aggregates; the ANAF sample's CUIs stay in `data/` (not in git).
