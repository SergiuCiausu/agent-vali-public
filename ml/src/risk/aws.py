"""
The closure model on AWS (boto3 only). Resources come from the CloudFormation stack in
ml/cloud/stack.yaml; this module reads its outputs, so nothing is configured by hand.

    python -m risk.aws upload                 # data/bronze, data/gold, data/score -> s3://<bucket>/
    python -m risk.aws athena                 # the Athena tables (sql/01_tables.sql) + the analysis queries
    python -m risk.aws train [--wait]         # a SageMaker training job (stock scikit-learn image) on gold/
    python -m risk.aws register <job>         # a new version in the Model Registry, pending approval
    python -m risk.aws approve [<arn>]        # approve a version (default: the newest)
    python -m risk.aws score [--wait]         # Batch Transform with the newest approved version over score/,
                                              # then the scores as an Athena table (ro_company_risk.scores)
    python -m risk.aws status                 # the stack, the registry versions, the last jobs

Configuration (environment, all optional):
  AWS_PROFILE    the credentials; default: profile "sds" when it exists, else boto3's usual chain
  AWS_REGION     default: the profile's region
  RISK_STACK     the CloudFormation stack (default ro-company-risk)
  RISK_SKLEARN   the scikit-learn image version (default 1.2-1: AWS lists it for training and serving)
  RISK_INSTANCE  default ml.m5.large
Nothing here starts an endpoint: scoring is a batch job that stops when it is done.
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import tarfile
import time
from functools import lru_cache
from pathlib import Path

from risk.paths import BRONZE, GOLD, ML, REPORTS, SCORE

STACK = os.environ.get("RISK_STACK", "ro-company-risk")
SKLEARN = os.environ.get("RISK_SKLEARN", "1.2-1")
INSTANCE = os.environ.get("RISK_INSTANCE", "ml.m5.large")
# AWS's scikit-learn images per region (sagemaker-python-sdk, image_uri_config/sklearn.json, version 1.2-1;
# the same account serves the training and the inference image).
SKLEARN_ACCOUNTS = {
    "eu-north-1": "662702820516", "eu-central-1": "492215442770", "eu-central-2": "680994064768",
    "eu-west-1": "141502667606", "eu-west-2": "764974769150", "eu-west-3": "659782779980",
    "eu-south-1": "978288397137", "eu-south-2": "104374241257", "us-east-1": "683313688378",
    "us-east-2": "257758044811", "us-west-1": "746614075791", "us-west-2": "246618743249",
    "ca-central-1": "341280168497", "ap-northeast-1": "354813040037", "ap-southeast-1": "121021644041",
    "ap-southeast-2": "783357654285", "ap-south-1": "720646828776", "sa-east-1": "737474898029",
}
METRICS = ("val_pr_auc", "test_pr_auc", "test_roc_auc", "test_recall_top10pct", "test_f1_top_k", "test_brier")


# ---------------------------------------------------------------- setup
@lru_cache(maxsize=1)
def session():
    import boto3  # imported here so the rest of the package works without it

    s = boto3.Session()
    if "AWS_PROFILE" not in os.environ and "AWS_ACCESS_KEY_ID" not in os.environ and "sds" in s.available_profiles:
        s = boto3.Session(profile_name="sds")
    if not s.region_name:
        sys.exit("No AWS region: set AWS_REGION, or `aws configure set region <region> --profile <profile>`.")
    return s


def client(service: str):
    return session().client(service)


@lru_cache(maxsize=1)
def stack() -> dict:
    """The stack's outputs: Bucket, Database, WorkGroup, ModelGroup, SageMakerRoleArn."""
    try:
        got = client("cloudformation").describe_stacks(StackName=STACK)["Stacks"][0]
    except Exception as e:  # noqa: BLE001 - any failure here means the same thing to the user
        sys.exit(f"Stack {STACK} not found ({e}). Deploy ml/cloud/stack.yaml first (ml/cloud/README.md).")
    return {o["OutputKey"]: o["OutputValue"] for o in got.get("Outputs", [])}


def image() -> str:
    region = session().region_name
    if region not in SKLEARN_ACCOUNTS:
        sys.exit(f"Add the scikit-learn image account for {region} to SKLEARN_ACCOUNTS (sagemaker-python-sdk sklearn.json).")
    return f"{SKLEARN_ACCOUNTS[region]}.dkr.ecr.{region}.amazonaws.com/sagemaker-scikit-learn:{SKLEARN}-cpu-py3"


def s3uri(key: str) -> str:
    return f"s3://{stack()['Bucket']}/{key}"


# ---------------------------------------------------------------- upload + Athena
def upload() -> None:
    """Bronze, gold and the scoring file to S3, same layout as on disk (year=… folders for Athena)."""
    bucket, s3 = stack()["Bucket"], client("s3")
    n = 0
    for root, prefix, pattern in ((BRONZE, "bronze", "*.parquet"), (GOLD, "gold", "*.parquet"), (SCORE, "score", "*.csv")):
        for f in sorted(root.rglob(pattern)):
            key = f"{prefix}/{f.relative_to(root).as_posix()}"
            s3.upload_file(str(f), bucket, key)
            n += 1
            print(f"  {s3uri(key)}  {f.stat().st_size / 1e6:,.0f} MB", flush=True)
    if not n:
        sys.exit("Nothing to upload: run `python -m risk.data` and `python -m risk.gold` first.")
    print(f"{n} files uploaded.")


def query(sql: str) -> dict:
    """One statement in the stack's workgroup; waits; returns the execution."""
    ath = client("athena")
    qid = ath.start_query_execution(QueryString=sql, WorkGroup=stack()["WorkGroup"])["QueryExecutionId"]
    while True:
        e = ath.get_query_execution(QueryExecutionId=qid)["QueryExecution"]
        state = e["Status"]["State"]
        if state in ("SUCCEEDED", "FAILED", "CANCELLED"):
            if state != "SUCCEEDED":
                sys.exit(f"Athena {state}: {e['Status'].get('StateChangeReason')}\n{sql}")
            return e
        time.sleep(1.5)


def rows(sql: str) -> list[list[str]]:
    e = query(sql)
    got = client("athena").get_query_results(QueryExecutionId=e["QueryExecutionId"], MaxResults=50)
    return [[c.get("VarCharValue", "") for c in r["Data"]] for r in got["ResultSet"]["Rows"]]


def statements(path: Path) -> list[str]:
    """The SQL file's statements, comments dropped, <bucket> filled in."""
    text = path.read_text(encoding="utf-8").replace("<bucket>", stack()["Bucket"])
    text = "\n".join(line for line in text.splitlines() if not line.strip().startswith("--"))
    return [s.strip() for s in text.split(";") if s.strip()]


def athena() -> None:
    for sql in statements(ML / "sql" / "01_tables.sql"):
        query(sql)
    print("Tables: ro_company_risk.filings, ro_company_risk.dataset")
    for f in sorted((ML / "sql").glob("0[2-9]_*.sql")):
        for sql in statements(f):
            got = rows(sql)
            print(f"\n{f.name}:")
            for r in got[:12]:
                print("   " + " | ".join(r))
            if len(got) > 12:
                print(f"   … {len(got) - 12} more rows")


# ---------------------------------------------------------------- train + register
def code_archive() -> bytes:
    """sourcedir.tar.gz: the training and serving entry points, their requirements and the risk package."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for name in ("train_entry.py", "serve.py", "requirements.txt"):
            tar.add(ML / "sagemaker" / name, arcname=name)
        for f in (ML / "src" / "risk").glob("*.py"):
            tar.add(f, arcname=f"risk/{f.name}")
    return buf.getvalue()


def tuned_params() -> dict:
    """The settings `python -m risk.train` chose on the validation year (reports/metrics.json)."""
    p = json.loads((REPORTS / "metrics.json").read_text(encoding="utf-8"))["params"]["boosting"]
    return {"max_leaf_nodes": p["max_leaf_nodes"], "min_samples_leaf": p["min_samples_leaf"], "max_iter": p["trees"]}


def train(wait: bool, params: dict) -> str:
    st, s3, sm = stack(), client("s3"), client("sagemaker")
    job = f"{STACK}-{time.strftime('%Y%m%d-%H%M%S')}"
    code_key = f"code/{job}/sourcedir.tar.gz"
    s3.put_object(Bucket=st["Bucket"], Key=code_key, Body=code_archive())
    hyper = {k: json.dumps(v) for k, v in params.items()}
    hyper.update({"sagemaker_program": json.dumps("train_entry.py"),
                  "sagemaker_submit_directory": json.dumps(s3uri(code_key)),
                  "sagemaker_region": json.dumps(session().region_name)})
    sm.create_training_job(
        TrainingJobName=job,
        RoleArn=st["SageMakerRoleArn"],
        AlgorithmSpecification={
            "TrainingImage": image(), "TrainingInputMode": "File",
            # The entry script prints "test_pr_auc=0.1234"; SageMaker keeps these as the job's metrics.
            "MetricDefinitions": [{"Name": m, "Regex": rf"{m}=([0-9.]+)"} for m in METRICS],
        },
        HyperParameters=hyper,
        InputDataConfig=[{"ChannelName": "train", "DataSource": {"S3DataSource": {
            "S3DataType": "S3Prefix", "S3Uri": s3uri("gold/"), "S3DataDistributionType": "FullyReplicated"}}}],
        OutputDataConfig={"S3OutputPath": s3uri("models/")},
        ResourceConfig={"InstanceType": INSTANCE, "InstanceCount": 1, "VolumeSizeInGB": 10},
        StoppingCondition={"MaxRuntimeInSeconds": 3 * 3600},
        Tags=[{"Key": "project", "Value": STACK}],
    )
    print(f"Started {job} on {INSTANCE} with {params}.", flush=True)
    if wait:
        sm.get_waiter("training_job_completed_or_stopped").wait(TrainingJobName=job, WaiterConfig={"Delay": 30, "MaxAttempts": 360})
        d = sm.describe_training_job(TrainingJobName=job)
        metrics = {m["MetricName"]: round(m["Value"], 4) for m in d.get("FinalMetricDataList", [])}
        print(f"{d['TrainingJobStatus']} {d.get('FailureReason', '')} {metrics}")
        if d["TrainingJobStatus"] != "Completed":
            sys.exit(1)
    print(job)
    return job


def register(job: str) -> str:
    """
    A new model version, pending approval: the trained model, the image that serves it, the
    serving code, and the job's test metrics. Approving it (`approve`) makes `score` use it.
    """
    st, sm = stack(), client("sagemaker")
    d = sm.describe_training_job(TrainingJobName=job)
    if d["TrainingJobStatus"] != "Completed":
        sys.exit(f"{job} is {d['TrainingJobStatus']}, not Completed.")
    metrics = {m["MetricName"]: m["Value"] for m in d.get("FinalMetricDataList", [])}
    code = json.loads(d["HyperParameters"]["sagemaker_submit_directory"])
    arn = sm.create_model_package(
        ModelPackageGroupName=st["ModelGroup"],
        ModelPackageDescription=f"{job}: " + ", ".join(f"{k} {v:.4f}" for k, v in sorted(metrics.items())),
        ModelApprovalStatus="PendingManualApproval",
        CustomerMetadataProperties={"training_job": job, **{k: f"{v:.4f}" for k, v in metrics.items()}},
        InferenceSpecification={
            "Containers": [{
                "Image": d["AlgorithmSpecification"]["TrainingImage"],
                "ModelDataUrl": d["ModelArtifacts"]["S3ModelArtifacts"],
                "Environment": {"SAGEMAKER_PROGRAM": "serve.py", "SAGEMAKER_SUBMIT_DIRECTORY": code,
                                "SAGEMAKER_REGION": session().region_name},
            }],
            "SupportedContentTypes": ["text/csv"], "SupportedResponseMIMETypes": ["text/csv"],
            "SupportedTransformInstanceTypes": [INSTANCE],
        },
    )["ModelPackageArn"]
    print(f"Registered {arn} (pending approval).")
    print(arn)
    return arn


def versions(status: str | None = None) -> list[dict]:
    kw = {"ModelApprovalStatus": status} if status else {}
    return client("sagemaker").list_model_packages(ModelPackageGroupName=stack()["ModelGroup"], SortBy="CreationTime",
                                                   SortOrder="Descending", MaxResults=50, **kw)["ModelPackageSummaryList"]


def approve(arn: str | None) -> str:
    if not arn:
        got = versions()
        if not got:
            sys.exit("No model versions yet: train and register one first.")
        arn = got[0]["ModelPackageArn"]
    client("sagemaker").update_model_package(ModelPackageArn=arn, ModelApprovalStatus="Approved",
                                             ApprovalDescription="Approved with python -m risk.aws approve")
    print(f"Approved {arn}")
    return arn


# ---------------------------------------------------------------- batch scoring
def score(wait: bool, year: int | None, skip_if_none: bool = False) -> str | None:
    """
    The newest approved version scores every company in score/year=<year>/ with Batch Transform
    (no endpoint: the instance runs only for the job). Output: scores/<job>/features.csv.out,
    one `cui,probability` line per company, then the Athena table ro_company_risk.scores over it.
    """
    st, sm = stack(), client("sagemaker")
    approved = versions("Approved")
    if not approved:
        msg = "No approved model version: `python -m risk.aws approve` after checking the registered metrics."
        if skip_if_none:
            print(msg + " Skipping.")
            return None
        sys.exit(msg)
    pkg = approved[0]["ModelPackageArn"]
    if year is None:
        keys = client("s3").list_objects_v2(Bucket=st["Bucket"], Prefix="score/").get("Contents", [])
        years = sorted({int(m.group(1)) for k in keys if (m := re.search(r"year=(\d{4})/", k["Key"]))})
        if not years:
            sys.exit("Nothing under score/: run `python -m risk.gold` and `python -m risk.aws upload`.")
        year = years[-1]
    job = f"{STACK}-score-{year}-{time.strftime('%Y%m%d-%H%M%S')}"
    sm.create_model(ModelName=job, ExecutionRoleArn=st["SageMakerRoleArn"], Containers=[{"ModelPackageName": pkg}],
                    Tags=[{"Key": "project", "Value": STACK}])
    out = s3uri(f"scores/{job}/")
    sm.create_transform_job(
        TransformJobName=job, ModelName=job,
        BatchStrategy="MultiRecord", MaxPayloadInMB=6,
        TransformInput={"DataSource": {"S3DataSource": {"S3DataType": "S3Prefix", "S3Uri": s3uri(f"score/year={year}/")}},
                        "ContentType": "text/csv", "SplitType": "Line"},
        TransformOutput={"S3OutputPath": out, "Accept": "text/csv", "AssembleWith": "Line"},
        TransformResources={"InstanceType": INSTANCE, "InstanceCount": 1},
        Tags=[{"Key": "project", "Value": STACK}],
    )
    print(f"Started {job}: model version {pkg.rsplit('/', 1)[-1]} scores the {year} companies -> {out}", flush=True)
    if wait:
        sm.get_waiter("transform_job_completed_or_stopped").wait(TransformJobName=job, WaiterConfig={"Delay": 30, "MaxAttempts": 240})
        d = sm.describe_transform_job(TransformJobName=job)
        print(f"{d['TransformJobStatus']} {d.get('FailureReason', '')}")
        sm.delete_model(ModelName=job)  # only a pointer to the registry version; the version stays
        if d["TransformJobStatus"] != "Completed":
            sys.exit(1)
        scores_table(job, year)
    print(job)
    return job


def scores_table(job: str, year: int) -> None:
    """ro_company_risk.scores over a finished scoring run, with a one-line summary as a check."""
    query("DROP TABLE IF EXISTS ro_company_risk.scores")
    query(f"""CREATE EXTERNAL TABLE ro_company_risk.scores (cui string, probability double)
              ROW FORMAT DELIMITED FIELDS TERMINATED BY ','
              LOCATION '{s3uri(f"scores/{job}/")}'
              TBLPROPERTIES ('scored_year' = '{year}', 'transform_job' = '{job}')""")
    got = rows("""SELECT count(*) AS companies, round(avg(probability), 4) AS mean_probability,
                         round(approx_percentile(probability, 0.9), 4) AS p90
                  FROM ro_company_risk.scores""")
    print("ro_company_risk.scores:", dict(zip(got[0], got[1])))


# ---------------------------------------------------------------- status
def status() -> None:
    st, sm = stack(), client("sagemaker")
    print(f"Stack {STACK} in {session().region_name}: {st}")
    print("Model versions:")
    for v in versions():
        p = sm.describe_model_package(ModelPackageName=v["ModelPackageArn"])
        print(f"  v{v.get('ModelPackageVersion')}  {v['ModelApprovalStatus']:<22} {p.get('ModelPackageDescription', '')}")
    for kind, call, key in (("Training", sm.list_training_jobs, "TrainingJobSummaries"),
                            ("Transform", sm.list_transform_jobs, "TransformJobSummaries")):
        print(f"{kind} jobs:")
        for j in call(NameContains=STACK, SortBy="CreationTime", SortOrder="Descending", MaxResults=5)[key]:
            print(f"  {j.get('TrainingJobName') or j.get('TransformJobName')}  {j.get('TrainingJobStatus') or j.get('TransformJobStatus')}")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("upload")
    sub.add_parser("athena")
    t = sub.add_parser("train", help="defaults: the settings risk.train chose (reports/metrics.json)")
    t.add_argument("--wait", action="store_true")
    t.add_argument("--max-leaf-nodes", type=int)
    t.add_argument("--min-samples-leaf", type=int)
    t.add_argument("--max-iter", type=int, help="number of trees")
    r = sub.add_parser("register")
    r.add_argument("job")
    ap_ = sub.add_parser("approve")
    ap_.add_argument("arn", nargs="?")
    s = sub.add_parser("score")
    s.add_argument("--wait", action="store_true")
    s.add_argument("--year", type=int)
    s.add_argument("--skip-if-none", action="store_true", help="exit quietly when no version is approved yet")
    sub.add_parser("status")
    a = ap.parse_args()
    if a.cmd == "upload":
        upload()
    elif a.cmd == "athena":
        athena()
    elif a.cmd == "train":
        p = tuned_params()
        for k in ("max_leaf_nodes", "min_samples_leaf", "max_iter"):
            if getattr(a, k) is not None:
                p[k] = getattr(a, k)
        train(a.wait, p)
    elif a.cmd == "register":
        register(a.job)
    elif a.cmd == "approve":
        approve(a.arn)
    elif a.cmd == "score":
        score(a.wait, a.year, a.skip_if_none)
    else:
        status()


if __name__ == "__main__":
    main()
