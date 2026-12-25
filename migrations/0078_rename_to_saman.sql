-- work is called Saman now. An instance that never chose its own name takes the new one; a name an
-- administrator entered stays as it is.
ALTER TABLE branding ALTER COLUMN title SET DEFAULT 'saman';
UPDATE branding SET title = 'saman', updated_at = now() WHERE title = 'work';
