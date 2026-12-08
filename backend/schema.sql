CREATE DATABASE IF NOT EXISTS whozin;
USE whozin;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('attendee', 'organizer', 'admin')
    NOT NULL DEFAULT 'attendee',
  account_status ENUM('active', 'suspended')
    NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  organizer_id INT NOT NULL,
  title VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  event_date DATE NOT NULL,
  event_time TIME NOT NULL,
  location VARCHAR(255) NOT NULL,
  image_url VARCHAR(500),
  ticket_price DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  capacity INT,
  status ENUM('published', 'cancelled', 'archived') NOT NULL DEFAULT 'published',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organizer_id) REFERENCES users(id) ON DELETE CASCADE
);


CREATE TABLE IF NOT EXISTS registrations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  attendee_id INT NOT NULL,
  event_id INT NOT NULL,
  registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  -- 0.00 for free registrations; what the attendee paid for a ticket bought through Stripe
  amount_paid DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  -- The Stripe Checkout Session that paid for the ticket, so one payment saves one ticket
  stripe_session_id VARCHAR(255) UNIQUE,

  UNIQUE (attendee_id, event_id),

  FOREIGN KEY (attendee_id)
    REFERENCES users(id)
    ON DELETE CASCADE,

  FOREIGN KEY (event_id)
    REFERENCES events(id)
    ON DELETE CASCADE
);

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
