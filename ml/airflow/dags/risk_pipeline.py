"""
The pipeline as an Airflow DAG (runs in ml/airflow/docker-compose.yml):

    download_bronze → gold → local_train_report
                           → aws_configured → upload_s3 → athena_tables
                                            → sagemaker_train → register (pending approval)
                                            → batch_score (the newest *approved* version)

Each task runs one of the package's commands, so the DAG adds orchestration (order, retries,
logs, a schedule) without duplicating code. A new model version waits in the Model Registry for
a person to approve it (`python -m risk.aws approve`); scoring always uses the newest approved
version, so a worse model never scores companies on its own. MFP publishes a new fiscal year
once a year, so it runs monthly, and skips the AWS half when no AWS credentials are passed in.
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
    description="MFP balance sheets → labels → features → SageMaker training → Model Registry → Batch Transform",
    schedule="@monthly",
    start_date=datetime(2026, 12, 1),
    catchup=False,
    default_args={"retries": 2, "retry_delay": timedelta(minutes=5)},
    tags=["ml", "aws"],
) as dag:
    download_bronze = BashOperator(task_id="download_bronze", bash_command=f"{RUN} risk.data")
    gold = BashOperator(task_id="gold", bash_command=f"{RUN} risk.gold")
    local_metrics = BashOperator(task_id="local_train_report", bash_command=f"{RUN} risk.train --no-charts --sample 0.2")
    aws_configured = ShortCircuitOperator(task_id="aws_configured",
                                          python_callable=lambda: bool(os.environ.get("AWS_ACCESS_KEY_ID")))
    upload_s3 = BashOperator(task_id="upload_s3", bash_command=f"{RUN} risk.aws upload")
    athena_tables = BashOperator(task_id="athena_tables", bash_command=f"{RUN} risk.aws athena")
    sagemaker_train = BashOperator(
        task_id="sagemaker_train",
        # The last line printed is the job name; XCom passes it to register.
        bash_command=f"set -o pipefail; {RUN} risk.aws train --wait | tail -1",
        do_xcom_push=True,
        execution_timeout=timedelta(hours=3),
    )
    register = BashOperator(
        task_id="register",
        bash_command=f"{RUN} risk.aws register {{{{ ti.xcom_pull(task_ids='sagemaker_train') }}}}",
    )
    batch_score = BashOperator(task_id="batch_score", bash_command=f"{RUN} risk.aws score --wait --skip-if-none",
                               execution_timeout=timedelta(hours=2))

    download_bronze >> gold >> [local_metrics, aws_configured]
    aws_configured >> upload_s3 >> [athena_tables, sagemaker_train]
    sagemaker_train >> register
    upload_s3 >> batch_score
