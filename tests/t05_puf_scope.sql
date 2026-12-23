-- Exactly the nineteen counties University Lands lists, with the acreage on its
-- map (2,104,773 acres in total). See docs/PROVENANCE.md.
SELECT COUNT(*) AS puf_counties, SUM(puf_acres) AS puf_acres
FROM dw.dim_county
WHERE is_puf_county = 1
HAVING COUNT(*) <> 19 OR SUM(puf_acres) <> 2104773;
