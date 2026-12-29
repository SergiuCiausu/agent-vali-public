# Airflow 3 with the project's packages. Built by docker-compose.yml.
FROM apache/airflow:3.1.0-python3.12
COPY requirements.txt /tmp/requirements.txt
# boto3 for the AWS tasks; the SageMaker SDK is left out (it pins many packages), so the
# training image comes from RISK_TRAINING_IMAGE in .env.
RUN pip install --no-cache-dir -r /tmp/requirements.txt "boto3>=1.35"
