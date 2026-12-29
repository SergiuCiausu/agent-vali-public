-- How many active companies stop filing for two years, by year.
SELECT year, count(*) AS active, sum(y) AS stopped, round(avg(y) * 100, 2) AS stopped_pct
FROM ro_company_risk.dataset
GROUP BY year
ORDER BY year;
