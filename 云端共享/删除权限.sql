-- 瑞星回忆林 · 补上"删除"权限（照片 / 留言 / 存储原文件）
-- 用法：Supabase 控制台 → SQL Editor → 新建查询 → 粘贴 → Run

drop policy if exists tp_delete on public.tree_photos;
drop policy if exists tn_delete on public.tree_notes;
drop policy if exists "tree photos delete" on storage.objects;

create policy tp_delete on public.tree_photos  for delete using (true);
create policy tn_delete on public.tree_notes   for delete using (true);
create policy "tree photos delete" on storage.objects
  for delete using (bucket_id = 'tree-photos');

-- 顺手清掉刚才检测时插入的一条探针留言（photo_id = __probe__）
delete from public.tree_notes where photo_id = '__probe__';