-- Profile details can be completed after signup. Existing values stay intact.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.customers
    ALTER COLUMN alternate_number DROP NOT NULL,
    ALTER COLUMN company_name DROP NOT NULL,
    ALTER COLUMN first_line_address DROP NOT NULL,
    ALTER COLUMN second_line_address DROP NOT NULL,
    ALTER COLUMN state DROP NOT NULL,
    ALTER COLUMN city DROP NOT NULL,
    ALTER COLUMN pin_code DROP NOT NULL,
    ALTER COLUMN status_remarks DROP NOT NULL;
COMMIT;
