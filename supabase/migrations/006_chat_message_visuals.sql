-- Store on-demand concept visuals (Mermaid or Animated SVG) on chat messages
alter table public.chat_messages
  add column if not exists visual jsonb;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'chat_messages'
      and policyname = 'Users can update their own chat messages'
  ) then
    create policy "Users can update their own chat messages"
      on public.chat_messages for update
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
end $$;
