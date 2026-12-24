-- Add is_active column to doctors and hospitals
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT FALSE;
ALTER TABLE hospitals ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT FALSE;

-- Additional fields for Doctors
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS qualifications TEXT;
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS availability JSONB;
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS rating NUMERIC(2,1) DEFAULT 0.0;

-- Set existing records to active for continuity
UPDATE doctors SET is_active = TRUE;
UPDATE hospitals SET is_active = TRUE;
