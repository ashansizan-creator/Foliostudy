-- Enable pgvector in extensions schema
create extension if not exists vector with schema extensions;

-- Utility trigger for updated_at
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Courses (Folders)
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  code text,
  description text,
  color text not null default '#4f46e5',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_courses_user_id on public.courses(user_id);

drop trigger if exists trg_courses_updated_at on public.courses;
create trigger trg_courses_updated_at
  before update on public.courses
  for each row execute function public.handle_updated_at();

alter table public.courses enable row level security;

create policy "Users can view their own courses"
  on public.courses for select
  using ((select auth.uid()) = user_id);

create policy "Users can create their own courses"
  on public.courses for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own courses"
  on public.courses for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own courses"
  on public.courses for delete
  using ((select auth.uid()) = user_id);

-- 2. Documents (Uploaded PDFs)
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  file_name text not null,
  storage_path text not null,
  file_size bigint not null default 0,
  page_count integer not null default 0,
  status text not null default 'processing' check (status in ('processing', 'ready', 'error')),
  is_scanned boolean not null default false,
  error_message text,
  gemini_file_uri text,
  gemini_file_name text,
  gemini_file_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_documents_course_id on public.documents(course_id);
create index if not exists idx_documents_user_id on public.documents(user_id);

alter table public.documents enable row level security;

create policy "Users can view their own documents"
  on public.documents for select
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own documents"
  on public.documents for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own documents"
  on public.documents for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own documents"
  on public.documents for delete
  using ((select auth.uid()) = user_id);

-- 3. Document Chunks (pgvector embeddings)
create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  page_number integer not null default 1,
  chunk_index integer not null default 0,
  content text not null,
  embedding extensions.vector(768) not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_document_chunks_document_id on public.document_chunks(document_id);
create index if not exists idx_document_chunks_course_id on public.document_chunks(course_id);
create index if not exists idx_document_chunks_user_id on public.document_chunks(user_id);
create index if not exists idx_document_chunks_embedding on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

alter table public.document_chunks enable row level security;

create policy "Users can view their own document chunks"
  on public.document_chunks for select
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own document chunks"
  on public.document_chunks for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own document chunks"
  on public.document_chunks for delete
  using ((select auth.uid()) = user_id);

-- Semantic retrieval RPC scoped to course + optional document subset
create or replace function public.match_course_chunks(
  query_embedding extensions.vector(768),
  match_course_id uuid,
  filter_document_ids uuid[] default null,
  match_count integer default 8
)
returns table (
  id uuid,
  document_id uuid,
  document_title text,
  file_name text,
  page_number integer,
  chunk_index integer,
  content text,
  similarity double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select
    dc.id,
    dc.document_id,
    d.title as document_title,
    d.file_name,
    dc.page_number,
    dc.chunk_index,
    dc.content,
    1 - (dc.embedding <=> query_embedding) as similarity
  from public.document_chunks dc
  join public.documents d on d.id = dc.document_id
  where dc.course_id = match_course_id
    and dc.user_id = (select auth.uid())
    and d.status = 'ready'
    and (filter_document_ids is null or dc.document_id = any(filter_document_ids))
  order by dc.embedding <=> query_embedding
  limit match_count;
$$;

-- 4. Chat Sessions
create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New Chat',
  selected_document_ids uuid[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chat_sessions_course_id on public.chat_sessions(course_id);
create index if not exists idx_chat_sessions_user_id on public.chat_sessions(user_id);

drop trigger if exists trg_chat_sessions_updated_at on public.chat_sessions;
create trigger trg_chat_sessions_updated_at
  before update on public.chat_sessions
  for each row execute function public.handle_updated_at();

alter table public.chat_sessions enable row level security;

create policy "Users can view their own chat sessions"
  on public.chat_sessions for select
  using ((select auth.uid()) = user_id);

create policy "Users can create their own chat sessions"
  on public.chat_sessions for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own chat sessions"
  on public.chat_sessions for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own chat sessions"
  on public.chat_sessions for delete
  using ((select auth.uid()) = user_id);

-- 5. Chat Messages
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  citations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_session_id on public.chat_messages(session_id);
create index if not exists idx_chat_messages_user_id on public.chat_messages(user_id);

alter table public.chat_messages enable row level security;

create policy "Users can view their own chat messages"
  on public.chat_messages for select
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own chat messages"
  on public.chat_messages for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own chat messages"
  on public.chat_messages for delete
  using ((select auth.uid()) = user_id);

-- 6. Practice Quizzes
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  question_types text[] not null default array['mcq']::text[],
  source_document_ids uuid[] not null default array[]::uuid[],
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_quizzes_course_id on public.quizzes(course_id);
create index if not exists idx_quizzes_user_id on public.quizzes(user_id);

alter table public.quizzes enable row level security;

create policy "Users can view their own quizzes"
  on public.quizzes for select
  using ((select auth.uid()) = user_id);

create policy "Users can create their own quizzes"
  on public.quizzes for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own quizzes"
  on public.quizzes for delete
  using ((select auth.uid()) = user_id);

-- 7. Quiz Attempts
create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  score numeric(6,2) not null default 0,
  total_questions integer not null default 0,
  feedback jsonb not null default '[]'::jsonb,
  completed_at timestamptz not null default now()
);

create index if not exists idx_quiz_attempts_quiz_id on public.quiz_attempts(quiz_id);
create index if not exists idx_quiz_attempts_course_id on public.quiz_attempts(course_id);
create index if not exists idx_quiz_attempts_user_id on public.quiz_attempts(user_id);

alter table public.quiz_attempts enable row level security;

create policy "Users can view their own quiz attempts"
  on public.quiz_attempts for select
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own quiz attempts"
  on public.quiz_attempts for insert
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own quiz attempts"
  on public.quiz_attempts for delete
  using ((select auth.uid()) = user_id);

-- 8. Private Storage Bucket for PDFs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('course-pdfs', 'course-pdfs', false, 31457280, array['application/pdf'])
on conflict (id) do nothing;

create policy "Users can upload PDFs to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'course-pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can view PDFs in their own folder"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'course-pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can update PDFs in their own folder"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'course-pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete PDFs in their own folder"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'course-pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
