-- Step 3b: pause and void.
--
-- Pause: the host can pause during the countdown, a question or a reveal.
--   While paused, the shared screen's clock stops, answers are rejected and
--   the room does not move on. On resume, an open question gets its
--   remaining time back, and the pause does not count as answer time.
-- Void: the host can void the current question during the question or its
--   reveal. It then counts for nobody. If the question was still open, it
--   closes at once.

-- Rooms ----------------------------------------------------------------------

alter table public.rooms
  -- When the game was paused; null while it runs.
  add column paused_at timestamptz,
  -- Whether the current question is voided. Shown live by phones and the
  -- shared screen; voided_questions below keeps the record of all of them.
  add column question_voided boolean not null default false;

-- Voided questions -----------------------------------------------------------

-- Every voided question, kept for the scores and for tuning questions later.
create table public.voided_questions (
  room_id uuid not null,
  quiz_number integer not null,
  question_number integer not null,
  voided_at timestamptz not null default now(),
  primary key (room_id, quiz_number, question_number),
  foreign key (room_id, quiz_number)
    references public.quizzes (room_id, quiz_number) on delete cascade
);

alter table public.voided_questions enable row level security;
revoke all on public.voided_questions from anon, authenticated;
grant select on public.voided_questions to anon, authenticated;

create policy "Anyone can read voided questions"
  on public.voided_questions for select to anon, authenticated using (true);

-- Host phone -----------------------------------------------------------------

-- Returns the room of the host with this player token. Only used by the
-- functions below. Error: not_host
create function public.room_id_for_host(p_player_token uuid)
returns uuid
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

  return v_room_id;
end;
$$;

-- Pauses the game. Returns false if there is nothing to pause (no question
-- running, or already paused).
create function public.pause_game(p_player_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid := public.room_id_for_host(p_player_token);
begin
  update public.rooms
    set paused_at = now()
    where id = v_room_id
      and phase in ('countdown', 'question', 'reveal')
      and paused_at is null;

  return found;
end;
$$;

-- Resumes the game. An open question is moved later by the length of the
-- pause, so players get the rest of their time and the pause does not count
-- as answer time. Returns false if the game was not paused.
create function public.resume_game(p_player_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid := public.room_id_for_host(p_player_token);
begin
  -- On the right of "=", the columns have their values from before the update.
  update public.rooms
    set paused_at = null,
        question_started_at = case
          when phase = 'question' then question_started_at + (now() - paused_at)
          else question_started_at
        end,
        question_ends_at = case
          when phase = 'question' then question_ends_at + (now() - paused_at)
          else question_ends_at
        end
    where id = v_room_id
      and paused_at is not null;

  return found;
end;
$$;

-- Voids the current question, during the question or its reveal. If the
-- question is still open it closes at once (the room goes to its reveal).
-- Voiding twice is harmless. Error: not_host, cannot_void
create function public.void_question(p_player_token uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid := public.room_id_for_host(p_player_token);
  v_room public.rooms;
begin
  select * into v_room
    from public.rooms
    where id = v_room_id
    for update;

  if v_room.phase not in ('question', 'reveal') then
    raise exception 'cannot_void';
  end if;

  insert into public.voided_questions (room_id, quiz_number, question_number)
    values (v_room.id, v_room.quiz_number, v_room.question_number)
    on conflict do nothing;

  update public.rooms
    set question_voided = true,
        phase = 'reveal'
    where id = v_room.id;
end;
$$;

-- Functions from step 3a, now aware of pause and void ------------------------

-- Same as before, and it also clears pause and void from the last quiz.
create or replace function public.start_quiz(
  p_player_token uuid,
  p_scoring_mode text,
  p_question_count integer,
  p_answer_seconds integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid;
  v_quiz_number integer;
begin
  if p_scoring_mode is null
    or p_scoring_mode not in ('most_correct', 'speed')
    or p_question_count is null
    or p_question_count not between 5 and 30
    or p_answer_seconds is null
    or p_answer_seconds not in (5, 10, 15, 20)
  then
    raise exception 'invalid_settings';
  end if;

  v_room_id := public.room_id_for_host(p_player_token);

  update public.rooms
    set phase = 'countdown',
        joining_open = false,
        quiz_number = quiz_number + 1,
        question_number = 0,
        question_started_at = null,
        question_ends_at = null,
        paused_at = null,
        question_voided = false
    where id = v_room_id and phase in ('lobby', 'results')
    returning quiz_number into v_quiz_number;

  if not found then
    raise exception 'already_started';
  end if;

  insert into public.quizzes
    (room_id, quiz_number, scoring_mode, question_count, answer_seconds)
    values
    (v_room_id, v_quiz_number, p_scoring_mode, p_question_count,
     p_answer_seconds);
end;
$$;

-- Same as before, and it rejects answers while the game is paused.
-- Errors: invalid_option, invalid_player_token, question_not_open, paused,
--   too_late, already_answered
create or replace function public.submit_answer(
  p_player_token uuid,
  p_option integer
)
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

  -- "for share" makes the shared screen (and the host) wait with closing,
  -- pausing or voiding the question until this answer is saved.
  select * into v_room
    from public.rooms
    where id = v_player.room_id
    for share;

  if v_room.phase <> 'question' then
    raise exception 'question_not_open';
  end if;

  if v_room.paused_at is not null then
    raise exception 'paused';
  end if;

  if now() > v_room.question_ends_at then
    raise exception 'too_late';
  end if;

  insert into public.answers
    (room_id, player_id, quiz_number, question_number, option, elapsed_ms)
    values (
      v_room.id,
      v_player.id,
      v_room.quiz_number,
      v_room.question_number,
      p_option,
      greatest(
        0,
        floor(extract(epoch from now() - v_room.question_started_at) * 1000)
      )::integer
    )
    on conflict (player_id, quiz_number, question_number) do nothing
    returning answered_at into v_answered_at;

  if v_answered_at is null then
    raise exception 'already_answered';
  end if;

  return v_answered_at;
end;
$$;

-- The shared screen's clock functions do nothing while the game is paused.

create or replace function public.open_question(p_screen_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid := public.room_id_for_screen(p_screen_token);
begin
  update public.rooms r
    set phase = 'question',
        question_started_at = now(),
        question_ends_at = now() + make_interval(secs => q.answer_seconds)
    from public.quizzes q
    where r.id = v_room_id
      and r.phase = 'countdown'
      and r.paused_at is null
      and q.room_id = r.id
      and q.quiz_number = r.quiz_number;

  return found;
end;
$$;

create or replace function public.reveal_question(p_screen_token uuid)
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
      and phase = 'question'
      and paused_at is null;

  return found;
end;
$$;

-- Same as before, and the next question starts out not voided.
create or replace function public.next_question(p_screen_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid := public.room_id_for_screen(p_screen_token);
begin
  update public.rooms r
    set phase = case
          when r.question_number + 1 < q.question_count then 'countdown'
          else 'results'
        end,
        question_number = least(r.question_number + 1, q.question_count - 1),
        joining_open = r.question_number + 1 >= q.question_count,
        question_voided = false
    from public.quizzes q
    where r.id = v_room_id
      and r.phase = 'reveal'
      and r.paused_at is null
      and q.room_id = r.id
      and q.quiz_number = r.quiz_number;

  return found;
end;
$$;

-- Who may call which function ------------------------------------------------

-- Supabase gives anon and authenticated access to new functions by default,
-- so take it away from all of them first.
revoke execute on function
  public.room_id_for_host(uuid),
  public.pause_game(uuid),
  public.resume_game(uuid),
  public.void_question(uuid)
  from public, anon, authenticated;

-- room_id_for_host is left out: it is only a helper for the functions here.
grant execute on function
  public.pause_game(uuid),
  public.resume_game(uuid),
  public.void_question(uuid)
  to anon, authenticated;
