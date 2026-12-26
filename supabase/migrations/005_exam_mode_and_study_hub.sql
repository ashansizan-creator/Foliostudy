-- Phase 2: Exam-style quizzes, weak spots tracking, and Study Hub (summaries + formula sheets)

-- 1. Extend quizzes with mode & past-exam calibration flag
alter table public.quizzes
  add column if not exists mode text not null default 'quick_drill'
  check (mode in ('quick_drill', 'uni_exam'));

alter table public.quizzes
  add column if not exists past_exam_style_used boolean not null default false;

-- 2. Weak Spots table (missed or skipped quiz questions for targeted drilling)
create table if not exists public.weak_spots (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  quiz_id uuid references public.quizzes(id) on delete set null,
  question jsonb not null,
  topic text not null default 'General Concept',
  source_document text,
  source_page integer,
  last_user_answer text,
  miss_count integer not null default 1,
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_weak_spots_course_id on public.weak_spots(course_id);
create index if not exists idx_weak_spots_user_id on public.weak_spots(user_id);
create index if not exists idx_weak_spots_quiz_id on public.weak_spots(quiz_id);

drop trigger if exists trg_weak_spots_updated_at on public.weak_spots;
create trigger trg_weak_spots_updated_at
  before update on public.weak_spots
  for each row execute function public.handle_updated_at();

alter table public.weak_spots enable row level security;

create policy "Users can view their own weak spots"
  on public.weak_spots for select
  using ((select auth.uid()) = user_id);

create policy "Users can create their own weak spots"
  on public.weak_spots for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own weak spots"
  on public.weak_spots for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own weak spots"
  on public.weak_spots for delete
  using ((select auth.uid()) = user_id);

-- 3. Study Materials table (saved Concept Summaries & Formula Sheets)
create table if not exists public.study_materials (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('summary', 'formula_sheet')),
  title text not null,
  topic text,
  source_scope text not null default 'All Course PDFs',
  source_document_ids uuid[] not null default array[]::uuid[],
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_study_materials_course_id on public.study_materials(course_id);
create index if not exists idx_study_materials_user_id on public.study_materials(user_id);

alter table public.study_materials enable row level security;

create policy "Users can view their own study materials"
  on public.study_materials for select
  using ((select auth.uid()) = user_id);

create policy "Users can create their own study materials"
  on public.study_materials for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own study materials"
  on public.study_materials for delete
  using ((select auth.uid()) = user_id);
