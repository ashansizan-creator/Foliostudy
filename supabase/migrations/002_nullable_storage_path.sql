-- Allow client-side extracted documents (up to 500 MB) without storing raw PDFs in Supabase Storage
alter table public.documents
  alter column storage_path drop not null;
