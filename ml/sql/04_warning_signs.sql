-- How much each warning sign raises the closure rate (the hand-written rule's ingredients).
SELECT sign, round(avg(CASE WHEN flag = 1 THEN y END) * 100, 2) AS with_sign_pct,
             round(avg(CASE WHEN flag = 0 THEN y END) * 100, 2) AS without_pct,
             round(avg(flag) * 100, 1) AS share_with_sign
FROM ro_company_risk.dataset
CROSS JOIN UNNEST(
  ARRAY['negative equity', 'loss', 'loss two years', 'turnover halved', 'no previous filing'],
  ARRAY[equity_negative, loss, loss_two_years, turnover_halved, CAST(1 - had_prev AS tinyint)]
) AS t(sign, flag)
WHERE year >= 2021
GROUP BY sign
ORDER BY with_sign_pct DESC;
