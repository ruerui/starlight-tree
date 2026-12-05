// 瑞星回忆林 · 云端配置（公共树多人共享）
// 这里放的是 Supabase 的公开参数（anon / publishable），网页里公开引用没问题。
// 千万不要把 service_role key 写进前端。

export const SUPABASE_URL = 'https://kmxqxhogimxzcftuwpno.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtteHF4aG9naW14emNmdHV3cG5vIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NzE0NDIsImV4cCI6MjExMjA0NzQ0Mn0.6mNaV7HKCe1AuWbG7c4zUNS_afVxAe9Sh8ZXwZo5MOY';

// 建 SQL 时用的存储桶名，与 云端共享/supabase_setup.sql 保持一致
export const PHOTO_BUCKET = 'tree-photos';
