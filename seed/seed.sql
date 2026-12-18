-- Order Processor — local dev seed (idempotent). Populates the E2E_BYPASS_AUTH test user's app data.
-- Run: bun run seed   (→ wrangler d1 execute order_processor --local --file ./seed/seed.sql)
-- NEVER run against --remote / production. Fixed ids + INSERT OR REPLACE = re-runnable.
-- Timestamps are seconds (unixepoch), matching Drizzle mode:"timestamp" on every column here.
-- Owner is the synthesized bypass user (e2e-test-user).
--
-- Order batches are never persisted to D1 — CSV → xlsx conversion and the output editor are
-- stateless/in-memory. The user-owned app data that hydrates the signed-in page is brand_settings.

INSERT OR IGNORE INTO users (id, email, email_verified, name, image, created_at, updated_at)
VALUES ('e2e-test-user', 'e2e@test.local', 1, 'E2E Test User', NULL, unixepoch('now'), unixepoch('now'));

-- Merchant profile: contact + SteadFast merchant id + selected courier (renders on the signed-in page
-- and seeds the output editor's batch defaults). selected_courier must equal the Courier enum value.
INSERT OR REPLACE INTO brand_settings (id, user_id, contact_name, contact_phone, merchant_id, selected_courier, created_at, updated_at)
VALUES ('seed-bs-1', 'e2e-test-user', 'Tanvir Ahmed', '01712-345678', 'SF-DHK-88421', 'SteadFast', unixepoch('now'), unixepoch('now'));
