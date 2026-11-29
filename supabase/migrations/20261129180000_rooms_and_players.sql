-- Step 1: rooms and players (room and join).
--
-- The browser uses the publishable key (database role "anon"). It may read
-- rooms and players, but it can only create or change them through the
-- functions create_room() and join_room() below, which check the input.

-- Tables ---------------------------------------------------------------------

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  -- 4 uppercase letters without I and O, which look like 1 and 0.
  code text not null unique check (code ~ '^[A-HJ-NP-Z]{4}$'),
  joining_open boolean not null default true,
  created_at timestamptz not null default now()
);

-- The secret in the "Scan to host" QR code. The phone that sends it first
-- becomes the host. It lives in its own table so that clients can never read it.
create table public.room_host_tokens (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  token uuid not null default gen_random_uuid()
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  nickname text not null check (
    char_length(nickname) between 1 and 16 and nickname = btrim(nickname)
  ),
  -- Index into the 16 avatars in lib/game/avatars.ts.
  avatar smallint not null check (avatar between 0 and 15),
  is_host boolean not null default false,
  joined_at timestamptz not null default now()
);

-- Nicknames are unique per room, ignoring upper and lower case.
create unique index players_room_nickname_key
  on public.players (room_id, lower(nickname));

-- At most one host per room.
create unique index players_one_host_per_room
  on public.players (room_id) where is_host;

-- Access: grants and Row Level Security --------------------------------------

alter table public.rooms enable row level security;
alter table public.room_host_tokens enable row level security;
alter table public.players enable row level security;

-- Start from no access, then allow reading only. Writes go through the
-- functions below.
revoke all on public.rooms, public.room_host_tokens, public.players
  from anon, authenticated;

grant select on public.rooms, public.players to anon, authenticated;

create policy "Anyone can read rooms"
  on public.rooms for select to anon, authenticated using (true);

create policy "Anyone can read players"
  on public.players for select to anon, authenticated using (true);

-- room_host_tokens gets no grant and no policy on purpose: only the
-- functions below (which run as the table owner) can use it.

-- Functions ------------------------------------------------------------------

-- Creates a room with a free random code. Returns the code and the host token
-- for the "Scan to host" QR code.
create function public.create_room()
returns table (room_id uuid, room_code text, host_token uuid)
language plpgsql
security definer
set search_path = ''
as $$
-- The output column room_id has the same name as a table column; in SQL
-- inside this function, room_id means the table column.
#variable_conflict use_column
declare
  letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  new_code text;
  new_id uuid;
begin
  for attempt in 1..20 loop
    new_code := '';
    for i in 1..4 loop
      new_code := new_code
        || substr(letters, 1 + floor(random() * length(letters))::int, 1);
    end loop;

    insert into public.rooms (code) values (new_code)
      on conflict (code) do nothing
      returning id into new_id;

    if new_id is not null then
      insert into public.room_host_tokens (room_id) values (new_id)
        returning token into host_token;
      room_id := new_id;
      room_code := new_code;
      return next;
      return;
    end if;
  end loop;

  raise exception 'no_free_room_code';
end;
$$;

-- Adds a player to a room. Pass the host token to join as the host.
-- Errors (the message is the code the app shows a text for):
--   room_not_found, joining_closed, invalid_nickname, invalid_avatar,
--   invalid_host_token, host_taken, nickname_taken
create function public.join_room(
  p_code text,
  p_nickname text,
  p_avatar integer,
  p_host_token uuid default null
)
returns public.players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_nickname text := btrim(p_nickname);
  v_is_host boolean := false;
  v_player public.players;
begin
  -- Lock the room so that two phones joining at the same time are handled
  -- one after the other.
  select * into v_room
    from public.rooms
    where code = upper(btrim(p_code))
    for update;

  if not found then
    raise exception 'room_not_found';
  end if;

  if not v_room.joining_open then
    raise exception 'joining_closed';
  end if;

  if v_nickname is null or char_length(v_nickname) not between 1 and 16 then
    raise exception 'invalid_nickname';
  end if;

  if p_avatar is null or p_avatar not between 0 and 15 then
    raise exception 'invalid_avatar';
  end if;

  if p_host_token is not null then
    if not exists (
      select 1 from public.room_host_tokens
        where room_id = v_room.id and token = p_host_token
    ) then
      raise exception 'invalid_host_token';
    end if;

    if exists (
      select 1 from public.players where room_id = v_room.id and is_host
    ) then
      raise exception 'host_taken';
    end if;

    v_is_host := true;
  end if;

  if exists (
    select 1 from public.players
      where room_id = v_room.id and lower(nickname) = lower(v_nickname)
  ) then
    raise exception 'nickname_taken';
  end if;

  insert into public.players (room_id, nickname, avatar, is_host)
    values (v_room.id, v_nickname, p_avatar, v_is_host)
    returning * into v_player;

  return v_player;
end;
$$;

revoke execute on function public.create_room() from public;
revoke execute on function public.join_room(text, text, integer, uuid)
  from public;

grant execute on function public.create_room() to anon, authenticated;
grant execute on function public.join_room(text, text, integer, uuid)
  to anon, authenticated;

-- Realtime -------------------------------------------------------------------

-- The shared screen listens for new players.
alter publication supabase_realtime add table public.players;
