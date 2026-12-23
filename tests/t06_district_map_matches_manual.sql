-- GP_DISTRICT agrees with the district conversion table printed in the PDQ dump
-- user manual (stored 01-14 values to the RRC district labels).
WITH manual AS (
    SELECT district_no, district_code FROM (VALUES
        ('01', '01'), ('02', '02'), ('03', '03'), ('04', '04'), ('05', '05'), ('06', '06'), ('07', '6E'),
        ('08', '7B'), ('09', '7C'), ('10', '08'), ('11', '8A'), ('12', '8B'), ('13', '09'), ('14', '10')
    ) AS v (district_no, district_code)
)
SELECT m.district_no, m.district_code AS manual_code, d.district_code AS gp_district_code
FROM manual AS m
JOIN stg.district AS d ON d.district_no = m.district_no
WHERE d.district_code <> m.district_code;
