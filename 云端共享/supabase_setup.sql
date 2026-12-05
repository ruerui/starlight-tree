-- 瑞星回忆林 · 公共树（多人共享）数据库初始化
-- 用法：Supabase 控制台 → SQL Editor → 新建查询 → 全选粘贴 → Run

-- 1) 照片表
create table if not exists public.tree_photos (
  id          uuid primary key default gen_random_uuid(),
  url         text not null,
  path        text not null,
  nick        text default '',
  tree_name   text default '瑞星回忆林',
  created_at  timestamptz default now()
);

-- 2) 留言表（挂在某张照片背面）
create table if not exists public.tree_notes (
  id          uuid primary key default gen_random_uuid(),
  photo_id    text not null,
  nick        text default '',
  body        text not null check (char_length(body) <= 200),
  created_at  timestamptz default now()
);

create index if not exists tree_notes_photo_idx on public.tree_notes (photo_id);

-- 3) 开放匿名读写（这是给公开圣诞树用的，任何访客都能挂照片/留言）
alter table public.tree_photos enable row level security;
alter table public.tree_notes  enable row level security;

drop policy if exists tp_read  on public.tree_photos;
drop policy if exists tp_write on public.tree_photos;
drop policy if exists tn_read  on public.tree_notes;
drop policy if exists tn_write on public.tree_notes;

create policy tp_read  on public.tree_photos for select using (true);
create policy tp_write on public.tree_photos for insert with check (true);
create policy tn_read  on public.tree_notes  for select using (true);
create policy tn_write on public.tree_notes  for insert with check (true);

-- 4) 照片存储桶（public 可读）
insert into storage.buckets (id, name, public)
values ('tree-photos', 'tree-photos', true)
on conflict (id) do update set public = true;

drop policy if exists "tree photos read"   on storage.objects;
drop policy if exists "tree photos upload" on storage.objects;

create policy "tree photos read" on storage.objects
  for select using (bucket_id = 'tree-photos');

create policy "tree photos upload" on storage.objects
  for insert with check (bucket_id = 'tree-photos');
