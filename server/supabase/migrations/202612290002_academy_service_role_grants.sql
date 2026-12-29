-- Repair/confirm least-privilege Academy API grants in the separate YDS Academy project.
-- This intentionally names only Academy objects and preserves RLS/private storage.
begin;

grant usage on schema public to service_role;

do $$
declare
  t text;
begin
  foreach t in array array[
    'academy_settings',
    'academy_courses',
    'academy_modules',
    'academy_lessons',
    'academy_enrollments',
    'academy_payments',
    'academy_internship_batches',
    'academy_internship_enrollments',
    'academy_internship_tasks',
    'academy_submissions',
    'academy_progress',
    'academy_test_attempts',
    'academy_lesson_submissions',
    'academy_certificates',
    'academy_student_names'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated, service_role', t);
    execute format('grant select, insert, update on table public.%I to service_role', t);
  end loop;
end $$;

revoke all on table public.academy_completion_eligibility from anon, authenticated, service_role;
grant select on table public.academy_completion_eligibility to service_role;

commit;

