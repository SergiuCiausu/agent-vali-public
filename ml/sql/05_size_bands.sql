-- Closure rate by size: micro companies close far more often.
SELECT CASE WHEN log_employees = 0 THEN 'no staff'
            WHEN log_employees <= ln(10) THEN '1-9'
            WHEN log_employees <= ln(50) THEN '10-49'
            ELSE '50+' END AS staff,
       count(*) AS companies, round(avg(y) * 100, 2) AS stopped_pct
FROM ro_company_risk.dataset
WHERE year >= 2021
GROUP BY 1
ORDER BY min(log_employees);
