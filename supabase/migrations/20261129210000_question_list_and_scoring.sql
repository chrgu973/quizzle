-- Step 3a: a list of questions, both scoring modes, final leaderboard.
--
-- A quiz now has several questions. Each question goes
--   countdown -> question -> reveal
-- and after the last reveal the room goes to "results", where the shared
-- screen shows the final leaderboard. Joining is open again in "results",
-- and the host can start the next quiz from there.

-- Quizzes --------------------------------------------------------------------

-- One row per quiz played in a room, with the settings it was played with.
create table public.quizzes (
  room_id uuid not null references public.rooms (id) on delete cascade,
  quiz_number integer not null,
  scoring_mode text not null check (scoring_mode in ('most_correct', 'speed')),
  question_count integer not null check (question_count between 5 and 30),
  answer_seconds integer not null check (answer_seconds in (5, 10, 15, 20)),
  started_at timestamptz not null default now(),
  primary key (room_id, quiz_number)
);

alter table public.quizzes enable row level security;
revoke all on public.quizzes from anon, authenticated;
grant select on public.quizzes to anon, authenticated;

create policy "Anyone can read quizzes"
  on public.quizzes for select to anon, authenticated using (true);

-- Rooms ----------------------------------------------------------------------

alter table public.rooms drop constraint rooms_phase_check;

alter table public.rooms
  add constraint rooms_phase_check check (
    phase in ('lobby', 'countdown', 'question', 'reveal', 'results')
  ),
  -- Which question of the current quiz is on, counting from 0.
  add column question_number integer not null default 0;

-- Answers --------------------------------------------------------------------

alter table public.answers
  add column question_number integer not null default 0,
  -- Milliseconds from the question opening to the answer, both measured by
  -- the database clock. Used for Speed points and for tie breaks.
  add column elapsed_ms integer not null default 0 check (elapsed_ms >= 0);

-- The defaults were only for answers saved before this migration.
alter table public.answers
  alter column question_number drop default,
  alter column elapsed_ms drop default;

-- One answer per player and question (was: per player and quiz).
alter table public.answers
  drop constraint answers_player_id_quiz_number_key,
  add constraint answers_one_per_question
    unique (player_id, quiz_number, question_number);

-- While a question is open, nobody can see what others answered to it.
drop policy "Anyone can read answers once the question has closed"
  on public.answers;

create policy "Anyone can read answers once the question has closed"
  on public.answers for select to anon, authenticated
  using (
    not exists (
      select 1 from public.rooms r
        where r.id = answers.room_id
          and r.phase = 'question'
          and r.quiz_number = answers.quiz_number
          and r.question_number = answers.question_number
    )
  );

-- Functions ------------------------------------------------------------------

drop function public.start_quiz(uuid);
drop function public.open_question(uuid, integer);
drop function public.finish_quiz(uuid);

-- Starts a quiz from the lobby or the results of the last quiz: closes
-- joining, saves the settings and begins the countdown to the first question.
-- Errors: invalid_settings, not_host, already_started
create function public.start_quiz(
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
        question_number = 0,
        question_started_at = null,
        question_ends_at = null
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

-- Saves a player's answer to the current question, stamped with the database
-- clock. Errors: invalid_option, invalid_player_token, question_not_open,
-- too_late, already_answered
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

-- countdown -> question, with the answer time of the current quiz.
create function public.open_question(p_screen_token uuid)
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
      and q.room_id = r.id
      and q.quiz_number = r.quiz_number;

  return found;
end;
$$;

-- reveal -> countdown to the next question, or reveal -> results after the
-- last question (joining opens again then).
create function public.next_question(p_screen_token uuid)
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
        joining_open = r.question_number + 1 >= q.question_count
    from public.quizzes q
    where r.id = v_room_id
      and r.phase = 'reveal'
      and q.room_id = r.id
      and q.quiz_number = r.quiz_number;

  return found;
end;
$$;

-- Who may call which function ------------------------------------------------

-- Supabase gives anon and authenticated access to new functions by default,
-- so take it away from all of them first.
revoke execute on function
  public.start_quiz(uuid, text, integer, integer),
  public.submit_answer(uuid, integer),
  public.open_question(uuid),
  public.next_question(uuid)
  from public, anon, authenticated;

grant execute on function
  public.start_quiz(uuid, text, integer, integer),
  public.submit_answer(uuid, integer),
  public.open_question(uuid),
  public.next_question(uuid)
  to anon, authenticated;
