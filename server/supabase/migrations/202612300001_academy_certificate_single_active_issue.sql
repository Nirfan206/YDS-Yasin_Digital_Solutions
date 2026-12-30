-- A student may have one active certificate per completed Academy item.
-- Revoked certificates remain in the audit history and may be reissued.
do $$
begin
  if exists (
    select 1
    from public.academy_certificates
    where not revoked
    group by student_id, item_type, item_id
    having count(*) > 1
  ) then
    raise exception 'Cannot add active certificate uniqueness: duplicate non-revoked certificates exist. Review and revoke duplicates before retrying.';
  end if;
end $$;

create unique index if not exists academy_certificates_one_active_per_item
  on public.academy_certificates (student_id, item_type, item_id)
  where not revoked;

