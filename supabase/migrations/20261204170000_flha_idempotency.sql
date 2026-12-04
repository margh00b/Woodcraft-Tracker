ALTER TABLE insite.flha
  ADD COLUMN IF NOT EXISTS idempotency_key uuid;

DO $
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'flha_idempotency_key_key'
      AND conrelid = 'insite.flha'::regclass
  ) THEN
    ALTER TABLE insite.flha
      ADD CONSTRAINT flha_idempotency_key_key UNIQUE (idempotency_key);
  END IF;
END;
$;

CREATE OR REPLACE FUNCTION insite.submit_flha_report (
  p_job_id bigint,
  p_hazards jsonb,
  p_acknowledgement boolean,
  p_submitted_by text,
  p_idempotency_key uuid
) RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_report_id bigint;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'Authentication is required'
      USING ERRCODE = '42501';
  END IF;

  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Idempotency key is required'
      USING ERRCODE = '22023';
  END IF;

  IF p_job_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.jobs WHERE id = p_job_id
  ) THEN
    RAISE EXCEPTION 'A valid job ID is required'
      USING ERRCODE = '22023';
  END IF;

  IF p_hazards IS NULL OR jsonb_typeof(p_hazards) <> 'object' THEN
    RAISE EXCEPTION 'Hazard assessment must be a JSON object'
      USING ERRCODE = '22023';
  END IF;

  IF p_acknowledgement IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Safety acknowledgement is required'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO insite.flha (
    job_id,
    hazards,
    acknowledgement,
    submitted_by,
    idempotency_key
  )
  VALUES (
    p_job_id,
    p_hazards,
    p_acknowledgement,
    p_submitted_by,
    p_idempotency_key
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_report_id;

  IF v_report_id IS NULL THEN
    SELECT id
      INTO v_report_id
      FROM insite.flha
      WHERE idempotency_key = p_idempotency_key;

    IF v_report_id IS NULL THEN
      RAISE EXCEPTION 'Unable to resolve the existing FLHA submission'
        USING ERRCODE = '40001';
    END IF;
  END IF;

  RETURN v_report_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION
  insite.submit_flha_report(bigint, jsonb, boolean, text, uuid)
TO authenticated;

REVOKE ALL ON FUNCTION
  insite.submit_flha_report(bigint, jsonb, boolean, text, uuid)
FROM PUBLIC;
