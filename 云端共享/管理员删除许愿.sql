-- 瑞星回忆林 · 管理员删除许愿（?admin=1 链接专用，需口令）
-- 用法：Supabase 控制台 → SQL Editor → 新建查询 → 粘贴 → Run

create or replace function public.admin_delete_wish(p_pass text, p_id text)
returns integer language plpgsql security definer set search_path = public as $fn$
declare n integer;
begin
  if not exists (select 1 from public.app_secrets where k = 'admin_pass' and v = p_pass) then
    raise exception 'bad password';
  end if;
  delete from public.tree_wishes where id = p_id::bigint;
  get diagnostics n = row_count;
  return n;
end $fn$;

grant execute on function public.admin_delete_wish(text, text) to anon, authenticated;
