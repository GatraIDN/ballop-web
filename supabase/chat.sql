-- BALLOP chat (/reporting): run once in Supabase > SQL Editor. Safe to run again.
-- Only the server (service role key) reads or writes these tables; access per room is checked in lib/chat.js.
create table if not exists public.chat_rooms (
  id text primary key,
  kind text not null check (kind in ('public', 'private', 'division', 'dm')),
  name text not null default '',
  about text not null default '',
  roles jsonb not null default '[]',
  members jsonb not null default '[]',
  pinned bigint,
  created_by text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  room_id text not null references public.chat_rooms (id) on delete cascade,
  user_id text not null,
  user_name text not null default '',
  text text not null default '',
  file jsonb,
  reply_to bigint,
  mentions jsonb not null default '[]',
  edited boolean not null default false,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chat_messages_room on public.chat_messages (room_id, id desc);
create index if not exists chat_messages_changed on public.chat_messages (room_id, updated_at);
create table if not exists public.chat_reads (
  room_id text not null references public.chat_rooms (id) on delete cascade,
  user_id text not null,
  last_id bigint not null default 0,
  primary key (room_id, user_id)
);
alter table public.chat_rooms enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_reads enable row level security;
-- no policies on purpose: the anon key cannot read or write these tables

-- last message and unread count of each room for one user
create or replace function public.chat_state(uid text, room_ids text[])
returns table (room_id text, last_id bigint, last_at timestamptz, last_by text, last_text text, last_file text, unread bigint, mentions bigint)
language sql stable set search_path = '' as $$
  select r.id, l.id, l.created_at, l.user_name, left(l.text, 120), l.file ->> 'name', coalesce(u.n, 0), coalesce(u.m, 0)
  from unnest(room_ids) as r (id)
  left join lateral (select * from public.chat_messages m where m.room_id = r.id and not m.deleted order by m.id desc limit 1) l on true
  left join public.chat_reads d on d.room_id = r.id and d.user_id = uid
  left join lateral (
    select count(*) n, count(*) filter (where m.mentions ? uid or m.mentions ? 'all') m
    from public.chat_messages m
    where m.room_id = r.id and m.id > coalesce(d.last_id, 0) and not m.deleted and m.user_id <> uid
  ) u on true
$$;
revoke all on function public.chat_state(text, text[]) from public, anon, authenticated;
grant execute on function public.chat_state(text, text[]) to service_role;

-- PRIVATE bucket for chat files, opened only through short signed links (50 MB per file)
insert into storage.buckets (id, name, public, file_size_limit)
values ('chat', 'chat', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;
