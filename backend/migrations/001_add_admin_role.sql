-- P5: Platform administration and soft deletion.
-- Preserve existing users, events and registrations.

ALTER TABLE users
MODIFY COLUMN role
ENUM('attendee', 'organizer', 'admin')
NOT NULL DEFAULT 'attendee';

ALTER TABLE users
ADD COLUMN account_status
ENUM('active', 'suspended')
NOT NULL DEFAULT 'active';

ALTER TABLE events
MODIFY COLUMN status
ENUM('published', 'cancelled', 'archived')
NOT NULL DEFAULT 'published';