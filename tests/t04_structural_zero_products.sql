-- The product unpivot keeps oil + casinghead gas for oil leases and gas +
-- condensate for gas wells. That is only lossless if the other two columns are
-- always zero. Any row returned here is production the warehouse would drop.
SELECT _source_row, oil_gas_code, oil_bbl, gas_mcf, cond_bbl, csgd_mcf
FROM stg.county_lease_month
WHERE reject_rule IS NULL
  AND ((oil_gas_code = 'O' AND (gas_mcf <> 0 OR cond_bbl <> 0))
    OR (oil_gas_code = 'G' AND (oil_bbl <> 0 OR csgd_mcf <> 0)));
