-- Add document categories (textbook, slides, past_exam, notes)
alter table public.documents
  add column if not exists category text not null default 'textbook'
  check (category in ('textbook', 'slides', 'past_exam', 'notes'));

create index if not exists idx_documents_course_category
  on public.documents(course_id, category);
