"""
The AWS side: S3 upload, a SageMaker training job, the Model Registry. boto3 only.

    python -m risk.aws upload                # data/bronze + data/gold -> s3://$RISK_BUCKET/
    python -m risk.aws train [--wait]        # a SageMaker training job on gold/dataset.parquet
    python -m risk.aws register <job-name>   # adds the job's model to the registry, with its metrics

Configuration (environment):
  RISK_BUCKET          the S3 bucket (in AWS_REGION, default eu-central-1)
  RISK_SAGEMAKER_ROLE  the IAM role SageMaker runs as (read the bucket, write models/)
  RISK_TRAINING_IMAGE  optional: the training image. Otherwise the scikit-learn image
                       for RISK_SKLEARN_VERSION (default 1.4-2) is looked up with the
                       SageMaker SDK (`pip install sagemaker`), so no account IDs or tags
                       are hard-coded here.
Credentials come from your AWS CLI login (`aws configure sso`); nothing is stored here.
"""
from __future__ import annotations

import argparse
import io
import json
import os
import sys
import tarfile
import time
from pathlib import Path

from risk.paths import BRONZE, GOLD, ML

REGION = os.environ.get("AWS_REGION", "eu-central-1")
MODEL_GROUP = "ro-company-risk"
INSTANCE = os.environ.get("RISK_INSTANCE", "ml.m5.large")


def _boto(service: str):
    import boto3  # imported here so the rest of the package works without it

    return boto3.client(service, region_name=REGION)


def _env(name: str) -> str:
    v = os.environ.get(name)
    if not v:
        sys.exit(f"{name} is not set (see `python -m risk.aws --help`).")
    return v


def upload() -> None:
    """Bronze and gold to S3, same layout as on disk (year=… partitions for Athena)."""
    bucket, s3 = _env("RISK_BUCKET"), _boto("s3")
    n = 0
    for root, prefix in ((BRONZE, "bronze"), (GOLD, "gold")):
        for f in sorted(root.rglob("*.parquet")):
            key = f"{prefix}/{f.relative_to(root).as_posix()}"
            s3.upload_file(str(f), bucket, key)
            n += 1
            print(f"  s3://{bucket}/{key}", flush=True)
    print(f"{n} files uploaded.")


def training_image() -> str:
    if os.environ.get("RISK_TRAINING_IMAGE"):
        return os.environ["RISK_TRAINING_IMAGE"]
    try:
        from sagemaker import image_uris
    except ImportError:
        sys.exit("Set RISK_TRAINING_IMAGE, or `pip install sagemaker` so the scikit-learn image can be looked up.")
    return image_uris.retrieve("sklearn", region=REGION, version=os.environ.get("RISK_SKLEARN_VERSION", "1.4-2"),
                               instance_type=INSTANCE, image_scope="training")


def code_archive() -> bytes:
    """sourcedir.tar.gz: the entry script, its requirements and the risk package."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        tar.add(ML / "sagemaker" / "train_entry.py", arcname="train_entry.py")
        tar.add(ML / "sagemaker" / "requirements.txt", arcname="requirements.txt")
        for f in (ML / "src" / "risk").glob("*.py"):
            tar.add(f, arcname=f"risk/{f.name}")
    return buf.getvalue()


def train(wait: bool, params: dict) -> str:
    bucket, role = _env("RISK_BUCKET"), _env("RISK_SAGEMAKER_ROLE")
    s3, sm = _boto("s3"), _boto("sagemaker")
    job = f"ro-company-risk-{time.strftime('%Y%m%d-%H%M%S')}"
    code_key = f"code/{job}/sourcedir.tar.gz"
    s3.put_object(Bucket=bucket, Key=code_key, Body=code_archive())
    hyper = {k: json.dumps(v) for k, v in params.items()}
    hyper.update({"sagemaker_program": json.dumps("train_entry.py"),
                  "sagemaker_submit_directory": json.dumps(f"s3://{bucket}/{code_key}"),
                  "sagemaker_region": json.dumps(REGION)})
    sm.create_training_job(
        TrainingJobName=job,
        RoleArn=role,
        AlgorithmSpecification={
            "TrainingImage": training_image(), "TrainingInputMode": "File",
            # The entry script prints "test_pr_auc=0.1234"; SageMaker keeps these as job metrics.
            "MetricDefinitions": [{"Name": m, "Regex": rf"{m}=([0-9.]+)"} for m in
                                  ("val_pr_auc", "test_pr_auc", "test_roc_auc", "test_recall_top10pct", "test_f1_top_k", "test_brier")],
        },
        HyperParameters=hyper,
        InputDataConfig=[{"ChannelName": "train", "DataSource": {"S3DataSource": {
            "S3DataType": "S3Prefix", "S3Uri": f"s3://{bucket}/gold/", "S3DataDistributionType": "FullyReplicated"}}}],
        OutputDataConfig={"S3OutputPath": f"s3://{bucket}/models/"},
        ResourceConfig={"InstanceType": INSTANCE, "InstanceCount": 1, "VolumeSizeInGB": 10},
        StoppingCondition={"MaxRuntimeInSeconds": 3 * 3600},
        Tags=[{"Key": "project", "Value": "ro-company-risk"}],
    )
    print(f"Started {job} on {INSTANCE}.", flush=True)
    if wait:
        sm.get_waiter("training_job_completed_or_stopped").wait(TrainingJobName=job, WaiterConfig={"Delay": 30, "MaxAttempts": 360})
        d = sm.describe_training_job(TrainingJobName=job)
        print(f"{d['TrainingJobStatus']}: {d.get('FailureReason', '')} {d.get('FinalMetricDataList', [])}")
        if d["TrainingJobStatus"] != "Completed":
            sys.exit(1)
    return job


def register(job: str) -> str:
    """A new model package version in the registry, pending manual approval, with the job's metrics."""
    sm = _boto("sagemaker")
    d = sm.describe_training_job(TrainingJobName=job)
    if d["TrainingJobStatus"] != "Completed":
        sys.exit(f"{job} is {d['TrainingJobStatus']}, not Completed.")
    try:
        sm.create_model_package_group(ModelPackageGroupName=MODEL_GROUP,
                                      ModelPackageGroupDescription="Romanian companies that stop filing within two years")
    except sm.exceptions.ClientError as e:
        if "already exists" not in str(e):
            raise
    metrics = {m["MetricName"]: m["Value"] for m in d.get("FinalMetricDataList", [])}
    image = d["AlgorithmSpecification"]["TrainingImage"]
    arn = sm.create_model_package(
        ModelPackageGroupName=MODEL_GROUP,
        ModelPackageDescription=json.dumps({"training_job": job, **metrics})[:1000],
        ModelApprovalStatus="PendingManualApproval",
        CustomerMetadataProperties={k: f"{v:.4f}" for k, v in metrics.items()},
        InferenceSpecification={"Containers": [{"Image": image, "ModelDataUrl": d["ModelArtifacts"]["S3ModelArtifacts"]}],
                                "SupportedContentTypes": ["application/x-parquet"], "SupportedResponseMIMETypes": ["text/csv"]},
    )["ModelPackageArn"]
    print(f"Registered {arn} (pending approval). Metrics: {metrics}")
    return arn


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("upload")
    t = sub.add_parser("train")
    t.add_argument("--wait", action="store_true")
    t.add_argument("--num-leaves", type=int, default=15)
    t.add_argument("--min-child-samples", type=int, default=1000)
    r = sub.add_parser("register")
    r.add_argument("job")
    a = ap.parse_args()
    if a.cmd == "upload":
        upload()
    elif a.cmd == "train":
        train(a.wait, {"num_leaves": a.num_leaves, "min_child_samples": a.min_child_samples})
    else:
        register(a.job)


if __name__ == "__main__":
    main()
