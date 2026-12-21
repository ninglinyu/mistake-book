-- 学习错题本 · 数据库结构（Supabase / PostgreSQL）
-- 在 Supabase SQL Editor 或 psql 中执行

create table if not exists public.mistakes (
  id               uuid primary key default gen_random_uuid(),
  subject          text        not null check (char_length(btrim(subject)) between 1 and 12),
  question         text        not null check (char_length(btrim(question)) between 1 and 2000),
  reason           text        not null default '' check (char_length(reason) <= 500),
  mastered         boolean     not null default false,
  review_count     integer     not null default 0,
  last_reviewed_at timestamptz,
  images           jsonb       not null default '[]'::jsonb,
  created_at       timestamptz not null default now()
);

-- 已在旧版表上升级时补字段（可重复执行）
alter table public.mistakes
  add column if not exists review_count     integer not null default 0,
  add column if not exists last_reviewed_at timestamptz,
  add column if not exists images           jsonb not null default '[]'::jsonb;

-- 错题图片存储桶（公开可读，匿名可写，仅课程演示用）
insert into storage.buckets (id, name, public)
values ('mistake-images', 'mistake-images', true)
on conflict (id) do update set public = true;

drop policy if exists mistake_images_read on storage.objects;
drop policy if exists mistake_images_insert on storage.objects;
drop policy if exists mistake_images_delete on storage.objects;
create policy mistake_images_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'mistake-images');
create policy mistake_images_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'mistake-images');
create policy mistake_images_delete on storage.objects for delete to anon, authenticated
  using (bucket_id = 'mistake-images');

create index if not exists mistakes_subject_idx on public.mistakes (subject);
create index if not exists mistakes_created_idx on public.mistakes (created_at desc);

-- 授予 Data API 角色表权限（Supabase 2025 新项目默认不再自动授权）
grant select, insert, update, delete on public.mistakes to anon, authenticated;

-- 行级安全：本项目为课程演示版，未接入登录，故对 anon 角色开放读写
alter table public.mistakes enable row level security;

drop policy if exists anon_all_mistakes on public.mistakes;
create policy anon_all_mistakes on public.mistakes
  for all to anon using (true) with check (true);
