-- Industries (CAEN division) with the highest and lowest closure rates, recent years, 2,000+ companies.
SELECT caen2, count(*) AS companies, round(avg(y) * 100, 2) AS stopped_pct
FROM ro_company_risk.dataset
WHERE year >= 2021
GROUP BY caen2
HAVING count(*) >= 2000
ORDER BY stopped_pct DESC;
