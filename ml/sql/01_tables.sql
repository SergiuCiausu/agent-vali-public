-- Athena tables over the parquet files in S3. `python -m risk.aws athena` runs this with <bucket> filled in.
-- Partition projection: Athena finds the year=… folders itself, no MSCK REPAIR needed.

CREATE DATABASE IF NOT EXISTS ro_company_risk;

CREATE EXTERNAL TABLE IF NOT EXISTS ro_company_risk.filings (
  cui string, caen string,
  fixed_assets double, current_assets double, inventories double, receivables double, cash double,
  prepaid_expenses double, debts double, deferred_income double, provisions double, equity double,
  paid_capital double, state_patrimony double, turnover double, total_revenue double,
  total_expenses double, gross_profit double, gross_loss double, net_profit double, net_loss double,
  employees double, form string
)
PARTITIONED BY (year int)
STORED AS PARQUET
LOCATION 's3://<bucket>/bronze/'
TBLPROPERTIES (
  'projection.enabled' = 'true',
  'projection.year.type' = 'integer',
  'projection.year.range' = '2016,2030',
  'storage.location.template' = 's3://<bucket>/bronze/year=${year}/'
);

-- Gold: one row per active company and year t, with y = 1 if it files nothing for t+1 and t+2.
-- Only the columns the queries use; parquet lets Athena skip the rest.
CREATE EXTERNAL TABLE IF NOT EXISTS ro_company_risk.dataset (
  cui string, y tinyint, year bigint, caen2 string,
  log_employees double, equity_negative tinyint, loss tinyint, loss_two_years tinyint,
  turnover_halved tinyint, had_prev tinyint, full_form tinyint
)
STORED AS PARQUET
LOCATION 's3://<bucket>/gold/';
