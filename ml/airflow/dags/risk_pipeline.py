"""
The pipeline as an Airflow DAG (runs in ml/airflow/docker-compose.yml):

    download_bronze → gold → local_train_report
                           → aws_configured → upload_s3 → sagemaker_train → register

Each task runs one of the package's commands, so the DAG adds orchestration (order,
retries, logs, a schedule) without duplicating code. MFP publishes a new fiscal year once
a year, so it runs monthly and skips the AWS half unless RISK_BUCKET is set.
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta

from airflow.providers.standard.operators.bash import BashOperator
from airflow.providers.standard.operators.python import ShortCircuitOperator
from airflow.sdk import DAG

RUN = "cd /opt/ml && PYTHONPATH=src python -m"

with DAG(
    dag_id="ro_company_risk",
    description="MFP balance sheets → labels → features → SageMaker training → Model Registry",
    schedule="@monthly",
    start_date=datetime(2026, 12, 1),
    catchup=False,
    default_args={"retries": 2, "retry_delay": timedelta(minutes=5)},
    tags=["ml", "aws"],
) as dag:
    download_bronze = BashOperator(task_id="download_bronze", bash_command=f"{RUN} risk.data")
    gold = BashOperator(task_id="gold", bash_command=f"{RUN} risk.gold")
    local_metrics = BashOperator(task_id="local_train_report", bash_command=f"{RUN} risk.train --no-charts --sample 0.2")
    aws_configured = ShortCircuitOperator(task_id="aws_configured", python_callable=lambda: bool(os.environ.get("RISK_BUCKET")))
    upload_s3 = BashOperator(task_id="upload_s3", bash_command=f"{RUN} risk.aws upload")
    sagemaker_train = BashOperator(
        task_id="sagemaker_train",
        # The last line printed is the job name; XCom passes it to register.
        bash_command=f"set -o pipefail; {RUN} risk.aws train --wait | tee /tmp/train.log && grep -o 'ro-company-risk-[0-9-]*' /tmp/train.log | head -1",
        do_xcom_push=True,
        execution_timeout=timedelta(hours=3),
    )
    register = BashOperator(
        task_id="register",
        bash_command=f"{RUN} risk.aws register {{{{ ti.xcom_pull(task_ids='sagemaker_train') }}}}",
    )

    download_bronze >> gold >> [local_metrics, aws_configured]
    aws_configured >> upload_s3 >> sagemaker_train >> register
