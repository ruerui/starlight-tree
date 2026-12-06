-- 管理员删除权限（只有知道口令的人能删任何人的照片/留言）
create table if not exists public.app_secrets (k text primary key, v text not null);
alter table public.app_secrets enable row level security;

-- 收掉之前"谁都能删"的公开删除策略
drop policy if exists tp_delete on public.tree_photos;
drop policy if exists tn_delete on public.tree_notes;
drop policy if exists "tree photos delete" on storage.objects;

create or replace function public.admin_delete_photo(p_pass text, p_id uuid)
returns integer language plpgsql security definer set search_path = public as $fn$
declare n integer;
begin
  if not exists (select 1 from public.app_secrets where k = 'admin_pass' and v = p_pass) then
    raise exception 'bad password';
  end if;
  begin
    delete from storage.objects
     where bucket_id = 'tree-photos'
       and name = (select path from public.tree_photos where id = p_id);
  exception when others then null;
  end;
  delete from public.tree_notes where photo_id = p_id::text;
  delete from public.tree_photos where id = p_id;
  get diagnostics n = row_count;
  return n;
end $fn$;

create or replace function public.admin_delete_note(p_pass text, p_id uuid)
returns integer language plpgsql security definer set search_path = public as $fn$
declare n integer;
begin
  if not exists (select 1 from public.app_secrets where k = 'admin_pass' and v = p_pass) then
    raise exception 'bad password';
  end if;
  delete from public.tree_notes where id = p_id;
  get diagnostics n = row_count;
  return n;
end $fn$;

grant execute on function public.admin_delete_photo(text, uuid) to anon, authenticated;
grant execute on function public.admin_delete_note(text, uuid) to anon, authenticated;

insert into public.app_secrets(k, v) values ('admin_pass', 'ruirui1206')
on conflict (k) do update set v = excluded.v;