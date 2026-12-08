-- Run once, connected to the existing Whozin database (e.g. on Aiven), to add paid tickets.
-- New databases created from schema.sql already have these columns and the refunded_payments table.

ALTER TABLE registrations
  ADD COLUMN amount_paid DECIMAL(8,2) NOT NULL DEFAULT 0.00 AFTER registered_at,
  ADD COLUMN stripe_session_id VARCHAR(255) NULL AFTER amount_paid,
  ADD UNIQUE KEY uq_registrations_stripe_session (stripe_session_id);

-- Paid tickets that were refunded through Stripe. A refunded payment can't be
-- saved as a ticket again, and this keeps a record of every refund.
CREATE TABLE IF NOT EXISTS refunded_payments (
  stripe_session_id VARCHAR(255) PRIMARY KEY,
  attendee_id INT NOT NULL,
  event_id INT NOT NULL,
  amount_refunded DECIMAL(8,2) NOT NULL,
  refunded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (attendee_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);
