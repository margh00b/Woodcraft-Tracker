-- Add review status to Insite installation and inspection reports.
-- The columns may already exist from a manual database change, so this is safe to apply either way.

ALTER TABLE insite.install_reports
  ADD COLUMN IF NOT EXISTS status text;

ALTER TABLE insite.inspection_reports
  ADD COLUMN IF NOT EXISTS status text;

ALTER TABLE insite.install_reports
  ALTER COLUMN status SET DEFAULT 'unprocessed';

ALTER TABLE insite.inspection_reports
  ALTER COLUMN status SET DEFAULT 'unprocessed';

UPDATE insite.install_reports
SET status = 'unprocessed'
WHERE status IS NULL;

UPDATE insite.inspection_reports
SET status = 'unprocessed'
WHERE status IS NULL;

ALTER TABLE insite.install_reports
  ALTER COLUMN status SET NOT NULL;

ALTER TABLE insite.inspection_reports
  ALTER COLUMN status SET NOT NULL;

ALTER TABLE insite.install_reports
  DROP CONSTRAINT IF EXISTS install_reports_status_check;

ALTER TABLE insite.install_reports
  ADD CONSTRAINT install_reports_status_check
  CHECK (status IN ('unprocessed', 'reviewed'));

ALTER TABLE insite.inspection_reports
  DROP CONSTRAINT IF EXISTS inspection_reports_status_check;

ALTER TABLE insite.inspection_reports
  ADD CONSTRAINT inspection_reports_status_check
  CHECK (status IN ('unprocessed', 'reviewed'));

-- Existing UPDATE RLS policies already permit authenticated users to update reports.
-- No role-specific restriction is added: any signed-in user can review or unreview.
