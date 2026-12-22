-- Only the backend database owner should access these tables.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "servis" ENABLE ROW LEVEL SECURITY;
