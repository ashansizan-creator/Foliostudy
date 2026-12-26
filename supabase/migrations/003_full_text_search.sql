-- Replace pgvector embeddings with native Postgres Full-Text Search (tsvector + GIN)
drop function if exists public.match_course_chunks(extensions.vector, uuid, uuid[], integer);
drop index if exists public.idx_document_chunks_embedding;

alter table public.document_chunks
  drop column if exists embedding;

alter table public.document_chunks
  add column if not exists fts tsvector
  generated always as (to_tsvector('english', coalesce(content, ''))) stored;

create index if not exists idx_document_chunks_fts
  on public.document_chunks using gin (fts);

-- Full-text search RPC scoped to course + optional document subset
-- Uses OR-joined lexemes for high recall on conversational questions while
-- boosting exact AND matches higher via ts_rank_cd.
create or replace function public.search_course_chunks(
  query_text text,
  match_course_id uuid,
  filter_document_ids uuid[] default null,
  match_count integer default 10
)
returns table (
  id uuid,
  document_id uuid,
  document_title text,
  file_name text,
  page_number integer,
  chunk_index integer,
  content text,
  rank double precision
)
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  base_tsq tsquery;
  or_tsq tsquery;
  and_tsq tsquery;
  raw_plain text;
begin
  base_tsq := plainto_tsquery('english', coalesce(query_text, ''));
  raw_plain := base_tsq::text;

  if raw_plain is null or raw_plain = '' then
    return;
  end if;

  or_tsq := to_tsquery('english', replace(raw_plain, ' & ', ' | '));
  and_tsq := websearch_to_tsquery('english', coalesce(query_text, ''));

  return query
  select
    dc.id,
    dc.document_id,
    d.title as document_title,
    d.file_name,
    dc.page_number,
    dc.chunk_index,
    dc.content,
    (
      (case when and_tsq is not null and dc.fts @@ and_tsq then 2.0 else 1.0 end)
      * ts_rank_cd(dc.fts, or_tsq, 32)
    )::double precision as rank
  from public.document_chunks dc
  join public.documents d on d.id = dc.document_id
  where dc.course_id = match_course_id
    and dc.user_id = (select auth.uid())
    and d.status = 'ready'
    and (filter_document_ids is null or dc.document_id = any(filter_document_ids))
    and dc.fts @@ or_tsq
  order by rank desc, dc.page_number asc, dc.chunk_index asc
  limit match_count;
end;
$$;
