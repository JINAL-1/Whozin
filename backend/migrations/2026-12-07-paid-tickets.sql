-- Run once, connected to the existing Whozin database (e.g. on Aiven), to add paid tickets.
-- New databases created from schema.sql already have these columns.

ALTER TABLE registrations
  ADD COLUMN amount_paid DECIMAL(8,2) NOT NULL DEFAULT 0.00 AFTER registered_at,
  ADD COLUMN stripe_session_id VARCHAR(255) NULL AFTER amount_paid,
  ADD UNIQUE KEY uq_registrations_stripe_session (stripe_session_id);
