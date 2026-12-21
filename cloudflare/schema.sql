-- 图像记忆单词 · Cloudflare D1 数据库结构（替代 Supabase）
-- 用法：npx wrangler d1 execute word-memory-db --remote --file=cloudflare/schema.sql

-- 1) 用户表：邮箱 + 密码（PBKDF2-SHA256 加盐哈希，存 salt$hash）
create table if not exists users (
  id         text primary key,
  email      text not null unique,
  pw_hash    text not null,
  created_at text not null
);

-- 2) 学习进度表：每个用户一行，整体进度存 JSON 文本
create table if not exists user_progress (
  user_id    text primary key references users (id) on delete cascade,
  progress   text not null default '{}',
  stories    text not null default '{}',
  quiz_count integer not null default 0,
  last_day   text not null default '',
  updated_at text not null
);
