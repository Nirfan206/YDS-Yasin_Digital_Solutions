-- YDS Academy is hosted in its own Supabase project. Never apply this migration to YDS Neon.
create extension if not exists pgcrypto;
create type public.academy_payment_status as enum ('pending','approved','rejected');
create type public.academy_enrollment_status as enum ('active','completed','dropped');

create table public.academy_settings (
  id integer primary key default 1 check(id=1), payment_amount_fampay_qr numeric(12,2) not null default 0 check(payment_amount_fampay_qr>=0),
  fam_pay_qr_key text, course_prices jsonb not null default '{}'::jsonb, internship_prices jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.academy_settings(id) values(1) on conflict do nothing;
create table public.academy_courses (
  id uuid primary key default gen_random_uuid(), title text not null, slug text not null unique, description text not null,
  category text not null, price numeric(12,2) not null check(price>=0), thumbnail_key text, published boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index academy_courses_public on public.academy_courses(published,category);
create table public.academy_modules(id uuid primary key default gen_random_uuid(),course_id uuid not null references public.academy_courses on delete cascade,title text not null,description text not null default '',position integer not null default 0);
create index academy_modules_order on public.academy_modules(course_id,position);
create table public.academy_lessons(
  id uuid primary key default gen_random_uuid(),module_id uuid not null references public.academy_modules on delete cascade,title text not null,
  kind text not null check(kind in ('video','pdf','text','quiz','lab','assignment')),body text not null default '',material_key text,video_url text,
  position integer not null default 0,duration_seconds integer not null default 0 check(duration_seconds>=0),time_limit_seconds integer not null default 0 check(time_limit_seconds between 0 and 86400),
  quiz jsonb not null default '[]'::jsonb,created_at timestamptz not null default now()
);
create index academy_lessons_order on public.academy_lessons(module_id,position);
create table public.academy_enrollments(id uuid primary key default gen_random_uuid(),student_id text not null,course_id uuid not null references public.academy_courses,status public.academy_enrollment_status not null default 'active',payment_id uuid,created_at timestamptz not null default now(),unique(student_id,course_id));
create table public.academy_payments(
  id uuid primary key default gen_random_uuid(),student_id text not null,item_type text not null check(item_type in ('course','internship')),item_id text not null,
  transaction_reference text not null,proof_key text not null,amount numeric(12,2) not null check(amount>0),status public.academy_payment_status not null default 'pending',
  rejection_reason text,reviewed_by text,reviewed_at timestamptz,created_at timestamptz not null default now(),
  unique(transaction_reference)
);
create unique index academy_one_pending_payment on public.academy_payments(student_id,item_type,item_id) where status='pending';
create index academy_payment_review on public.academy_payments(status,created_at);
alter table public.academy_enrollments add constraint academy_enrollment_payment_fk foreign key(payment_id) references public.academy_payments;
create table public.academy_internship_batches(id uuid primary key default gen_random_uuid(),title text not null,description text not null,duration_days integer not null check(duration_days between 1 and 730),price numeric(12,2) not null check(price>=0),starts_at timestamptz,ends_at timestamptz,published boolean not null default false,created_at timestamptz not null default now());
create table public.academy_internship_enrollments(id uuid primary key default gen_random_uuid(),student_id text not null,batch_id uuid not null references public.academy_internship_batches,status public.academy_enrollment_status not null default 'active',payment_id uuid references public.academy_payments,created_at timestamptz not null default now(),unique(student_id,batch_id));
create table public.academy_internship_tasks(id uuid primary key default gen_random_uuid(),batch_id uuid not null references public.academy_internship_batches on delete cascade,title text not null,description text not null,due_at timestamptz,position integer not null default 0);
create table public.academy_submissions(id uuid primary key default gen_random_uuid(),student_id text not null,task_id uuid not null references public.academy_internship_tasks,submission_key text not null,notes text not null default '',score integer check(score between 0 and 100),feedback text,approved boolean not null default false,evaluated_by text,evaluated_at timestamptz,created_at timestamptz not null default now(),unique(student_id,task_id));
create table public.academy_progress(id uuid primary key default gen_random_uuid(),student_id text not null,course_id uuid not null references public.academy_courses on delete cascade,lesson_id uuid not null references public.academy_lessons on delete cascade,completed boolean not null default false,score integer check(score between 0 and 100),submission_key text,duration_seconds integer not null default 0,updated_at timestamptz not null default now(),unique(student_id,lesson_id));
create table public.academy_test_attempts(id uuid primary key default gen_random_uuid(),student_id text not null,lesson_id uuid not null references public.academy_lessons on delete cascade,started_at timestamptz not null,expires_at timestamptz not null,submitted_at timestamptz,score integer check(score between 0 and 100),unique(student_id,lesson_id));
create index academy_test_attempt_active on public.academy_test_attempts(student_id,lesson_id,started_at desc);
create table public.academy_lesson_submissions(id uuid primary key default gen_random_uuid(),student_id text not null,course_id uuid not null references public.academy_courses on delete cascade,lesson_id uuid not null references public.academy_lessons on delete cascade,submission_key text not null,notes text not null default '',score integer check(score between 0 and 100),feedback text,approved boolean not null default false,evaluated_by text,evaluated_at timestamptz,created_at timestamptz not null default now(),unique(student_id,lesson_id));
create table public.academy_certificates(id uuid primary key default gen_random_uuid(),certificate_number text not null unique,student_id text not null,student_name text not null,item_type text not null check(item_type in ('course','internship')),item_id uuid not null,item_title text not null,issued_by text not null,issued_at timestamptz not null default now(),revoked boolean not null default false);
create index academy_cert_public on public.academy_certificates(certificate_number) where not revoked;

-- Completion is computed from lessons and approved internship task submissions. Admin issuance
-- requires this view to report eligibility. A manual completion approval is represented by all tasks approved.
create view public.academy_completion_eligibility as
 select e.student_id,'course'::text item_type,e.course_id item_id,c.title item_title,
   (count(l.id)>0 and count(l.id) filter(where p.completed)=count(l.id)) eligible
 from public.academy_enrollments e join public.academy_courses c on c.id=e.course_id
 left join public.academy_modules m on m.course_id=e.course_id left join public.academy_lessons l on l.module_id=m.id
 left join public.academy_progress p on p.lesson_id=l.id and p.student_id=e.student_id
 where e.status='active' group by e.student_id,e.course_id,c.title
 union all
 select e.student_id,'internship',e.batch_id,b.title,(count(t.id)>0 and count(t.id) filter(where s.approved)=count(t.id))
 from public.academy_internship_enrollments e join public.academy_internship_batches b on b.id=e.batch_id
 left join public.academy_internship_tasks t on t.batch_id=e.batch_id left join public.academy_submissions s on s.task_id=t.id and s.student_id=e.student_id
 where e.status='active' group by e.student_id,e.batch_id,b.title;

-- Public data is only served through the YDS API. RLS blocks direct client access. The server
-- uses the project service role key, which is never sent to browsers and whose endpoints enforce YDS auth.
create table public.academy_student_names(student_id text primary key,full_name text not null);
do $$ declare t text; begin
  foreach t in array array['academy_settings','academy_courses','academy_modules','academy_lessons','academy_enrollments','academy_payments','academy_internship_batches','academy_internship_enrollments','academy_internship_tasks','academy_submissions','academy_progress','academy_test_attempts','academy_lesson_submissions','academy_certificates','academy_student_names'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant all on public.%I to service_role',t);
  end loop;
end $$;
revoke all on public.academy_completion_eligibility from anon,authenticated;
grant select on public.academy_completion_eligibility to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('academy-private','academy-private',false,20971520,array['image/png','image/jpeg','image/webp','application/pdf','video/mp4','video/webm','text/plain','application/zip']) on conflict(id) do update set public=false,file_size_limit=20971520,allowed_mime_types=excluded.allowed_mime_types;
-- No anon/authenticated storage policies: objects are only uploaded and signed by the YDS API.
