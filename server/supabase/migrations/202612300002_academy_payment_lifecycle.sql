-- Lock payment review and activate Academy enrollment in the same transaction.
-- Legacy YDS internships are synchronized in the existing YDS database by the API.
create or replace function public.academy_review_payment(
  p_payment_id uuid,
  p_status text,
  p_reviewed_by text,
  p_rejection_reason text default null
)
returns setof public.academy_payments
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  payment_row public.academy_payments%rowtype;
  item_uuid uuid;
begin
  if p_status not in ('approved', 'rejected') then
    raise exception 'Payment review status must be approved or rejected.' using errcode = '22023';
  end if;
  if p_status = 'rejected' and length(trim(coalesce(p_rejection_reason, ''))) < 3 then
    raise exception 'A rejection reason is required.' using errcode = '22023';
  end if;

  select * into payment_row
  from public.academy_payments
  where id = p_payment_id
  for update;

  if not found or payment_row.status <> 'pending'::public.academy_payment_status then
    return;
  end if;

  update public.academy_payments
  set status = p_status::public.academy_payment_status,
      reviewed_by = p_reviewed_by,
      reviewed_at = now(),
      rejection_reason = case when p_status = 'rejected' then trim(p_rejection_reason) else null end
  where id = p_payment_id
  returning * into payment_row;

  if p_status = 'approved' and payment_row.item_type = 'course' then
    select id into item_uuid
    from public.academy_courses
    where id::text = payment_row.item_id;
    if not found then
      raise exception 'The paid course no longer exists.' using errcode = '23503';
    end if;
    insert into public.academy_enrollments(student_id, course_id, payment_id, status)
    values (payment_row.student_id, item_uuid, payment_row.id, 'active'::public.academy_enrollment_status)
    on conflict (student_id, course_id) do update
      set status = 'active'::public.academy_enrollment_status,
          payment_id = excluded.payment_id;
  elsif p_status = 'approved' and payment_row.item_type = 'internship' then
    select id into item_uuid
    from public.academy_internship_batches
    where id::text = payment_row.item_id;
    if found then
      insert into public.academy_internship_enrollments(student_id, batch_id, payment_id, status)
      values (payment_row.student_id, item_uuid, payment_row.id, 'active'::public.academy_enrollment_status)
      on conflict (student_id, batch_id) do update
        set status = 'active'::public.academy_enrollment_status,
            payment_id = excluded.payment_id;
    end if;
  end if;

  return next payment_row;
end;
$$;

revoke all on function public.academy_review_payment(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.academy_review_payment(uuid, text, text, text) to service_role;
