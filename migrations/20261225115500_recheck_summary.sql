-- A previously successful summary is no proof of the new daily CSV. Preserve
-- payment, approval, grant, expiry and history. The normal verifier reuses
-- the original grant when the user next opens a still-active case.
update public.ro_cases
set body = body || jsonb_build_object(
    'available', false,
    'version', (body->>'version')::integer + 1,
    'phase', case when body->>'phase' = 'Resolved'
                    and body->>'approvedAt' is not null
                    and body->>'grants' = '1'
                  then 'Verifying' else 'Needs review' end,
    'reason', 'The previous check covered a summary. Verify the daily report before closing.',
    'entries', coalesce(body->'entries', '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'at', floor(extract(epoch from now()) * 1000)::bigint,
        'label', 'Report format changed',
        'detail', 'Previous check covered a summary only. No new grant.',
        'tone', 'plain'
      )
    )
)
where expires > now() and body->>'available' = 'true' and body->>'proof' is null;
