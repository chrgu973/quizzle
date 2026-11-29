-- Step 2: one hard-coded question.
--
-- The game moves through these phases, stored in rooms.phase:
--   lobby -> countdown -> question -> reveal -> lobby
-- The host phone starts (lobby -> countdown). The shared screen runs the game
-- clock and moves on to the next phases. The question itself is in the app
-- code (lib/game/questions.ts); the database only stores which option each
-- player picked, and when.

-- Secrets --------------------------------------------------------------------

-- One table for all secrets of a room. Clients can never read it.
alter table public.room_host_tokens rename to room_secrets;
alter table public.room_secrets rename column token to host_token;

-- Proves that a browser is the shared screen, which runs the game clock.
alter table public.room_secrets
  add column screen_token uuid not null default gen_random_uuid();

-- Proves that a phone is this player, so nobody can answer for someone else.
-- No grant and no policy on purpose: only the functions below can use it.
create table public.player_secrets (
  player_id uuid primary key references public.players (id) on delete cascade,
  token uuid not null default gen_random_uuid()
);

alter table public.player_secrets enable row level security;
revoke all on public.player_secrets from anon, authenticated;

-- Game state -----------------------------------------------------------------

alter table public.rooms
  add column phase text not null default 'lobby'
    check (phase in ('lobby', 'countdown', 'question', 'reveal')),
  -- Counts the quizzes played in this room. Answers belong to one quiz.
  add column quiz_number integer not null default 0,
  -- Set by the database clock when the question opens.
  add column question_started_at timestamptz,
  add column question_ends_at timestamptz;

create table public.answers (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  quiz_number integer not null,
  -- 0–3: which of the four options the player picked.
  option smallint not null check (option between 0 and 3),
  -- Stamped by the database clock, never by the phone.
  answered_at timestamptz not null default now(),
  -- One answer per player and question.
  unique (player_id, quiz_number)
);

create index answers_room_quiz on public.answers (room_id, quiz_number);

alter table public.answers enable row level security;
revoke all on public.answers from anon, authenticated;
grant select on public.answers to anon, authenticated;

-- While the question is open, nobody can see what others answered.
create policy "Anyone can read answers once the question has closed"
  on public.answers for select to anon, authenticated
  using (
    not exists (
      select 1 from public.rooms r
        where r.id = answers.room_id
          and r.phase = 'question'
          and r.quiz_number = answers.quiz_number
    )
  );

-- Phones and the shared screen follow the phase live.
alter publication supabase_realtime add table public.rooms;

-- Functions from step 1, now with the new secrets ----------------------------

drop function public.create_room();
drop function public.join_room(text, text, integer, uuid);

-- Creates a room with a free random code. Returns the host token (for the
-- "Scan to host" QR code) and the screen token (kept by the shared screen).
create function public.create_room()
returns table (room_id uuid, room_code text, host_token uuid, screen_token uuid)
language plpgsql
security definer
set search_path = ''
as $$
-- The output columns have the same names as table columns; in SQL inside
-- this function, those names mean the table columns.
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
      insert into public.room_secrets (room_id) values (new_id)
        returning host_token, screen_token into host_token, screen_token;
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
-- Returns {"player": <players row>, "token": <player token>}.
-- Errors: room_not_found, joining_closed, invalid_nickname, invalid_avatar,
--   invalid_host_token, host_taken, nickname_taken
create function public.join_room(
  p_code text,
  p_nickname text,
  p_avatar integer,
  p_host_token uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_nickname text := btrim(p_nickname);
  v_is_host boolean := false;
  v_player public.players;
  v_token uuid;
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
      select 1 from public.room_secrets
        where room_id = v_room.id and host_token = p_host_token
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

  insert into public.player_secrets (player_id) values (v_player.id)
    returning token into v_token;

  return jsonb_build_object('player', to_jsonb(v_player), 'token', v_token);
end;
$$;

-- Host phone -----------------------------------------------------------------

-- Starts a quiz: closes joining and begins the countdown.
-- Errors: not_host, already_started
create function public.start_quiz(p_player_token uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid;
begin
  select p.room_id into v_room_id
    from public.player_secrets s
    join public.players p on p.id = s.player_id
    where s.token = p_player_token and p.is_host;

  if not found then
    raise exception 'not_host';
  end if;

  update public.rooms
    set phase = 'countdown',
        joining_open = false,
        quiz_number = quiz_number + 1,
        question_started_at = null,
        question_ends_at = null
    where id = v_room_id and phase = 'lobby';

  if not found then
    raise exception 'already_started';
  end if;
end;
$$;

-- Phones ---------------------------------------------------------------------

-- Saves a player's answer, stamped with the database clock.
-- Errors: invalid_option, invalid_player_token, question_not_open, too_late,
--   already_answered
create function public.submit_answer(p_player_token uuid, p_option integer)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player public.players;
  v_room public.rooms;
  v_answered_at timestamptz;
begin
  if p_option is null or p_option not between 0 and 3 then
    raise exception 'invalid_option';
  end if;

  select p.* into v_player
    from public.player_secrets s
    join public.players p on p.id = s.player_id
    where s.token = p_player_token;

  if not found then
    raise exception 'invalid_player_token';
  end if;

  -- "for share" makes the shared screen wait with closing the question
  -- until this answer is saved, so the reveal never misses an answer.
  select * into v_room
    from public.rooms
    where id = v_player.room_id
    for share;

  if v_room.phase <> 'question' then
    raise exception 'question_not_open';
  end if;

  if now() > v_room.question_ends_at then
    raise exception 'too_late';
  end if;

  insert into public.answers (room_id, player_id, quiz_number, option)
    values (v_room.id, v_player.id, v_room.quiz_number, p_option)
    on conflict (player_id, quiz_number) do nothing
    returning answered_at into v_answered_at;

  if v_answered_at is null then
    raise exception 'already_answered';
  end if;

  return v_answered_at;
end;
$$;

-- Shared screen (the game clock) ---------------------------------------------

-- Returns the room for a screen token. Only used by the functions below.
create function public.room_id_for_screen(p_screen_token uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid;
begin
  select room_id into v_room_id
    from public.room_secrets
    where screen_token = p_screen_token;

  if not found then
    raise exception 'invalid_screen_token';
  end if;

  return v_room_id;
end;
$$;

-- Each function below moves the room to its next phase and returns true. If
-- the room is not in the expected phase it changes nothing and returns false,
-- so calling it twice by mistake is harmless.

-- countdown -> question. The database clock sets when answering ends.
create function public.open_question(
  p_screen_token uuid,
  p_answer_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid := public.room_id_for_screen(p_screen_token);
begin
  if p_answer_seconds is null or p_answer_seconds not in (5, 10, 15, 20) then
    raise exception 'invalid_answer_time';
  end if;

  update public.rooms
    set phase = 'question',
        question_started_at = now(),
        question_ends_at = now() + make_interval(secs => p_answer_seconds)
    where id = v_room_id
      and phase = 'countdown';

  return found;
end;
$$;

-- question -> reveal.
create function public.reveal_question(p_screen_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid := public.room_id_for_screen(p_screen_token);
begin
  update public.rooms
    set phase = 'reveal'
    where id = v_room_id
      and phase = 'question';

  return found;
end;
$$;

-- reveal -> lobby. Joining opens again between quizzes.
create function public.finish_quiz(p_screen_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid := public.room_id_for_screen(p_screen_token);
begin
  update public.rooms
    set phase = 'lobby',
        joining_open = true
    where id = v_room_id
      and phase = 'reveal';

  return found;
end;
$$;

-- Who may call which function ------------------------------------------------

-- Supabase gives anon and authenticated access to new functions by default,
-- so take it away from all of them first.
revoke execute on function
  public.create_room(),
  public.join_room(text, text, integer, uuid),
  public.start_quiz(uuid),
  public.submit_answer(uuid, integer),
  public.room_id_for_screen(uuid),
  public.open_question(uuid, integer),
  public.reveal_question(uuid),
  public.finish_quiz(uuid)
  from public, anon, authenticated;

-- room_id_for_screen is left out: it is only a helper for the functions here.
grant execute on function
  public.create_room(),
  public.join_room(text, text, integer, uuid),
  public.start_quiz(uuid),
  public.submit_answer(uuid, integer),
  public.open_question(uuid, integer),
  public.reveal_question(uuid),
  public.finish_quiz(uuid)
  to anon, authenticated;
