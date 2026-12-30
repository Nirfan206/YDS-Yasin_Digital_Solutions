-- Extend the existing Academy authoring model without deleting existing content.
-- Apply only to the separate YDS Academy Supabase project.
begin;

alter table public.academy_courses
  add column if not exists learning_objectives jsonb not null default '[]'::jsonb,
  add column if not exists difficulty text not null default 'beginner',
  add column if not exists estimated_duration_minutes integer not null default 0,
  add column if not exists archived_at timestamptz;

alter table public.academy_courses
  add constraint academy_courses_difficulty_check
  check (difficulty in ('beginner', 'intermediate', 'advanced')) not valid;
alter table public.academy_courses
  validate constraint academy_courses_difficulty_check;
alter table public.academy_courses
  add constraint academy_courses_duration_check
  check (estimated_duration_minutes between 0 and 100000) not valid;
alter table public.academy_courses
  validate constraint academy_courses_duration_check;
alter table public.academy_courses
  add constraint academy_courses_objectives_array_check
  check (jsonb_typeof(learning_objectives) = 'array') not valid;
alter table public.academy_courses
  validate constraint academy_courses_objectives_array_check;

alter table public.academy_modules
  add column if not exists estimated_duration_minutes integer not null default 0,
  add column if not exists published boolean not null default true,
  add column if not exists archived_at timestamptz;

alter table public.academy_lessons
  add column if not exists description text not null default '',
  add column if not exists prerequisites uuid[] not null default '{}'::uuid[],
  add column if not exists is_required boolean not null default true,
  add column if not exists published boolean not null default true,
  add column if not exists archived_at timestamptz;

create index if not exists academy_courses_active_catalog
  on public.academy_courses (published, created_at desc)
  where archived_at is null;
create index if not exists academy_modules_active_order
  on public.academy_modules (course_id, position)
  where archived_at is null;
create index if not exists academy_lessons_active_order
  on public.academy_lessons (module_id, position)
  where archived_at is null;

create or replace view public.academy_completion_eligibility as
 select e.student_id,'course'::text item_type,e.course_id item_id,c.title item_title,
   (count(l.id) filter (where l.is_required) > 0 and count(l.id) filter (where l.is_required and p.completed) = count(l.id) filter (where l.is_required)) eligible
 from public.academy_enrollments e join public.academy_courses c on c.id=e.course_id
 left join public.academy_modules m on m.course_id=e.course_id and m.archived_at is null and m.published
 left join public.academy_lessons l on l.module_id=m.id and l.archived_at is null and l.published
 left join public.academy_progress p on p.lesson_id=l.id and p.student_id=e.student_id
 where e.status='active' group by e.student_id,e.course_id,c.title
 union all
 select e.student_id,'internship',e.batch_id,b.title,(count(t.id)>0 and count(t.id) filter(where s.approved)=count(t.id))
 from public.academy_internship_enrollments e join public.academy_internship_batches b on b.id=e.batch_id
 left join public.academy_internship_tasks t on t.batch_id=e.batch_id left join public.academy_submissions s on s.task_id=t.id and s.student_id=e.student_id
 where e.status='active' group by e.student_id,e.batch_id,b.title;

create or replace function public.academy_reorder_modules(
  p_course_id uuid,
  p_module_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  expected_count integer;
begin
  select count(*) into expected_count
  from public.academy_modules
  where course_id = p_course_id and archived_at is null;

  if cardinality(coalesce(p_module_ids, '{}'::uuid[])) <> expected_count
     or (select count(distinct module_id) from unnest(coalesce(p_module_ids, '{}'::uuid[])) as ids(module_id)) <> expected_count
     or exists (
       select 1
       from unnest(coalesce(p_module_ids, '{}'::uuid[])) as ids(module_id)
       left join public.academy_modules m
         on m.id = ids.module_id and m.course_id = p_course_id and m.archived_at is null
       where m.id is null
     ) then
    raise exception 'Module order must include every active module in this course exactly once.' using errcode = '22023';
  end if;

  update public.academy_modules m
  set position = ordering.ordinality::integer - 1
  from unnest(p_module_ids) with ordinality as ordering(module_id, ordinality)
  where m.id = ordering.module_id and m.course_id = p_course_id and m.archived_at is null;
end;
$$;

create or replace function public.academy_reorder_lessons(
  p_module_id uuid,
  p_lesson_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  expected_count integer;
begin
  select count(*) into expected_count
  from public.academy_lessons
  where module_id = p_module_id and archived_at is null;

  if cardinality(coalesce(p_lesson_ids, '{}'::uuid[])) <> expected_count
     or (select count(distinct lesson_id) from unnest(coalesce(p_lesson_ids, '{}'::uuid[])) as ids(lesson_id)) <> expected_count
     or exists (
       select 1
       from unnest(coalesce(p_lesson_ids, '{}'::uuid[])) as ids(lesson_id)
       left join public.academy_lessons l
         on l.id = ids.lesson_id and l.module_id = p_module_id and l.archived_at is null
       where l.id is null
     ) then
    raise exception 'Lesson order must include every active lesson in this module exactly once.' using errcode = '22023';
  end if;

  update public.academy_lessons l
  set position = ordering.ordinality::integer - 1
  from unnest(p_lesson_ids) with ordinality as ordering(lesson_id, ordinality)
  where l.id = ordering.lesson_id and l.module_id = p_module_id and l.archived_at is null;

  if exists (
    select 1
    from public.academy_lessons lesson
    cross join lateral unnest(lesson.prerequisites) as prereq(lesson_id)
    join public.academy_lessons prerequisite on prerequisite.id = prereq.lesson_id
    where lesson.module_id = p_module_id
      and prerequisite.module_id = p_module_id
      and prerequisite.position >= lesson.position
  ) then
    raise exception 'Reordering cannot place a lesson before its prerequisite.' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.academy_reorder_modules(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.academy_reorder_lessons(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.academy_reorder_modules(uuid, uuid[]) to service_role;
grant execute on function public.academy_reorder_lessons(uuid, uuid[]) to service_role;

commit;
