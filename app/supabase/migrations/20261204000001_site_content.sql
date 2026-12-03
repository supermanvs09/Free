-- Website content the admin edits in the app (Staff → Website): café details,
-- opening hours, offers, combos, the shake reel, daily moods, photo strips,
-- seating areas, hero dishes and the ticker. The public website reads it with
-- the anon key; only owners can change it. Photos go to the existing public
-- menu-images bucket (owner-only writes) under site/.

create table public.site_content (
  id boolean primary key default true check (id),
  content jsonb not null default '{}'::jsonb
    check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 100000),
  updated_at timestamptz not null default now()
);

insert into public.site_content (id) values (true) on conflict (id) do nothing;

create trigger site_content_touch before update on public.site_content
  for each row execute function private.touch_updated_at();

alter table public.site_content enable row level security;

create policy "site content: public read" on public.site_content
  for select to anon, authenticated using (true);
create policy "site content: owner updates" on public.site_content
  for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

grant select on public.site_content to anon, authenticated;
grant update (content) on public.site_content to authenticated;

-- Activity log: one entry per save listing what changed. Café details are
-- logged field by field ("brand.phone": [before, after]); lists are logged as
-- their entry counts so the log never stores the whole page twice.
create function private.site_summary(p_value jsonb)
returns jsonb
language sql immutable set search_path = ''
as $$
  select case jsonb_typeof(p_value)
    when 'array' then to_jsonb(jsonb_array_length(p_value)::text || ' entries')
    when 'object' then to_jsonb('edited'::text)
    else p_value
  end
$$;
revoke all on function private.site_summary(jsonb) from public;

create function private.audit_site_content()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := coalesce(old.content, '{}'::jsonb);
  v_new jsonb := coalesce(new.content, '{}'::jsonb);
  v_changes jsonb := '{}'::jsonb;
  k text;
begin
  -- Café details, field by field.
  for k in
    select jsonb_object_keys(coalesce(v_old -> 'brand', '{}'::jsonb) || coalesce(v_new -> 'brand', '{}'::jsonb))
  loop
    if (v_old -> 'brand' -> k) is distinct from (v_new -> 'brand' -> k) then
      v_changes := v_changes || jsonb_build_object('brand.' || k, jsonb_build_array(
        private.site_summary(v_old -> 'brand' -> k), private.site_summary(v_new -> 'brand' -> k)));
    end if;
  end loop;
  -- Every other section as a whole.
  for k in select jsonb_object_keys((v_old - 'brand') || (v_new - 'brand')) loop
    if (v_old -> k) is distinct from (v_new -> k) then
      v_changes := v_changes || jsonb_build_object(k, jsonb_build_array(
        private.site_summary(v_old -> k), private.site_summary(v_new -> k)));
    end if;
  end loop;

  if v_changes <> '{}'::jsonb then
    perform private.audit('website', 'website.updated', 'site', 'Website', v_changes);
  end if;
  return null;
end
$$;
revoke all on function private.audit_site_content() from public;

create trigger site_content_audit after update on public.site_content
  for each row execute function private.audit_site_content();
