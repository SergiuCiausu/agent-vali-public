# The closure model on AWS

Train it on SageMaker, version it in the Model Registry, and score every company of the newest
year with Batch Transform, so the scores can be queried in Athena. Nothing keeps running: each
job starts an instance and stops it when it is done, so there is nothing to pay between runs.

```
  ml/data (your PC)                          AWS (one CloudFormation stack: stack.yaml)
  ─────────────────                          ─────────────────────────────────────────
  bronze/  gold/  score/ ── risk.aws upload ──▶ S3 bucket ──▶ Athena tables (sql/) ── risk.aws athena
                                                 │
                       risk.aws train ──▶ SageMaker training job (stock scikit-learn image)
                                                 │  models/<job>/output/model.tar.gz + test metrics
                    risk.aws register ──▶ Model Registry: new version, PendingManualApproval
                     risk.aws approve ──▶ Approved (after you read its metrics)
                       risk.aws score ──▶ Batch Transform: the newest approved version scores
                                          score/year=2025/ → scores/<job>/ → Athena table "scores"
```

| Piece | What it is |
|---|---|
| `stack.yaml` | Bucket (encrypted, private, HTTPS only), Glue database `ro_company_risk`, Athena workgroup (1 GB cap per query), Model Registry group, and the SageMaker role (reads `gold/`, `score/`, `code/`, `models/`; writes `models/`, `scores/`) |
| `../sagemaker/train_entry.py` | Runs inside the training job: same time split as local training, prints the metrics SageMaker records |
| `../sagemaker/serve.py` | Runs inside Batch Transform: CSV `cui,<features>` in, `cui,probability` out |
| `../src/risk/aws.py` | The commands below; reads everything else from the stack's outputs |

Model versioning: every training job becomes a numbered version in the registry with its test
metrics, the exact image, the model file and the serving code. A new version is
`PendingManualApproval` until someone approves it; scoring always uses the newest **approved**
version, so a worse model never scores companies by itself.

## Run it (PowerShell, from `ml/`)

Needs the AWS CLI signed in (`aws login --profile sds`, region set on the profile), and the local
pipeline run once (`risk.data`, `risk.gold`, `risk.train`). Install the AWS extra:

```powershell
.venv/Scripts/pip install -r requirements-aws.txt
```

1. Deploy the stack (about a minute):
   ```powershell
   aws cloudformation deploy --template-file cloud/stack.yaml --stack-name ro-company-risk --capabilities CAPABILITY_NAMED_IAM --profile sds
   ```
2. Upload the data (about 1 GB) and build the Athena tables:
   ```powershell
   $env:PYTHONPATH="src"
   .venv/Scripts/python -m risk.aws upload
   .venv/Scripts/python -m risk.aws athena
   ```
3. Train on SageMaker with the settings `risk.train` chose, then register the result:
   ```powershell
   .venv/Scripts/python -m risk.aws train --wait
   .venv/Scripts/python -m risk.aws register <job name printed by train>
   ```
4. Read the version's metrics (`risk.aws status`, or SageMaker → Model Registry in the console),
   then approve it and score the newest year:
   ```powershell
   .venv/Scripts/python -m risk.aws approve
   .venv/Scripts/python -m risk.aws score --wait
   ```
   In Athena (workgroup `ro-company-risk`):
   ```sql
   -- the CAEN divisions with the highest average risk, among those with 1,000+ companies
   SELECT substr(f.caen, 1, 2) AS division, count(*) AS companies, round(avg(s.probability), 3) AS mean_risk
   FROM ro_company_risk.scores s JOIN ro_company_risk.filings f ON f.cui = s.cui AND f.year = 2025
   GROUP BY 1 HAVING count(*) >= 1000 ORDER BY mean_risk DESC LIMIT 10;
   ```

With Airflow: export the login for the container, then start it (`ml/airflow`):
```powershell
aws configure export-credentials --profile sds --format powershell | Invoke-Expression
docker compose up
```
The DAG `ro_company_risk` runs the same steps; the approval stays a manual step.

## Cost

| Step | What runs | Roughly |
|---|---|---|
| Storage | ~1 GB in S3 | $0.02 a month |
| `athena` | 5 queries, a few hundred MB scanned in all | < $0.01 |
| `train` | one ml.m5.large for ~15–30 min | ~$0.05–0.10 |
| `score` | one ml.m5.large for ~10–15 min | ~$0.03–0.05 |

No endpoint is created. On the Free plan these come out of your credits.

## Tear down

```powershell
$b = aws cloudformation describe-stacks --stack-name ro-company-risk --profile sds --query "Stacks[0].Outputs[?OutputKey=='Bucket'].OutputValue" --output text
aws s3 rm "s3://$b" --recursive --profile sds
aws cloudformation delete-stack --stack-name ro-company-risk --profile sds
aws s3 rb "s3://$b" --profile sds
```
Deleting the stack also deletes the registry group only once its versions are deleted
(SageMaker → Model Registry). The bucket is kept by the stack on purpose, hence the last line.
