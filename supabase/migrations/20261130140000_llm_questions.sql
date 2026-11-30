-- Step 4a: questions written by an LLM instead of the hard-coded list.
--
-- The server (app/api/topic and app/api/questions) checks the host's topic,
-- generates a question set and saves it here with Supabase's secret key.
-- Browsers can't read these tables. They get the questions through
-- get_questions(), which only shows a question once it is on screen, and its
-- correct answer only from the reveal on. So neither players nor the host
-- can look ahead.

-- A topic the host chose, checked by the LLM, and the questions made for it.
-- "New set" makes a new row for the same topic.
create table public.question_sets (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  -- The topic as the host typed it.
  topic text not null check (char_length(topic) between 1 and 100),
  -- The clean title and topic areas from the topic check.
  title text not null,
  areas text[] not null,
  language text not null check (language in ('en', 'sv')),
  difficulty text not null
    check (difficulty in ('easy', 'medium', 'hard', 'rising', 'extreme')),
  created_at timestamptz not null default now()
);

create index question_sets_room_id on public.question_sets (room_id);

-- The questions of a set, in the order they are played. The options are
-- already shuffled.
create table public.set_questions (
  set_id uuid not null references public.question_sets (id) on delete cascade,
  question_number integer not null check (question_number >= 0),
  text text not null,
  options text[] not null check (cardinality(options) = 4),
  correct integer not null check (correct between 0 and 3),
  area text,
  difficulty text not null
    check (difficulty in ('easy', 'medium', 'hard', 'extreme')),
  primary key (set_id, question_number)
);

-- Which set a quiz plays. Null for quizzes from before step 4. A set is
-- played only once, so the next quiz gets new questions.
alter table public.quizzes
  add column question_set_id uuid references public.question_sets (id);

create unique index quizzes_question_set_once
  on public.quizzes (question_set_id);

-- What the game data doesn't record: rejected topics, regenerated sets,
-- failed generations, fallback use, generation time, tokens and cost.
create table public.events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  room_id uuid references public.rooms (id) on delete set null,
  kind text not null,
  data jsonb not null default '{}'
);

create index events_created_at on public.events (created_at);

-- Only the server (service_role, which skips RLS) may use these tables.
alter table public.question_sets enable row level security;
alter table public.set_questions enable row level security;
alter table public.events enable row level security;

revoke all on public.question_sets, public.set_questions, public.events
  from anon, authenticated;
grant select, insert on public.question_sets, public.set_questions,
  public.events to service_role;

-- start_quiz now takes the question set instead of a question count -------

drop function public.start_quiz(uuid, text, integer, integer);

create function public.start_quiz(
  p_player_token uuid,
  p_scoring_mode text,
  p_answer_seconds integer,
  p_question_set_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid;
  v_quiz_number integer;
  v_question_count integer;
begin
  if p_scoring_mode is null
    or p_scoring_mode not in ('most_correct', 'speed')
    or p_answer_seconds is null
    or p_answer_seconds not in (5, 10, 15, 20)
  then
    raise exception 'invalid_settings';
  end if;

  v_room_id := public.room_id_for_host(p_player_token);

  if not exists (
    select 1 from public.question_sets
      where id = p_question_set_id and room_id = v_room_id
  ) then
    raise exception 'invalid_question_set';
  end if;

  if exists (
    select 1 from public.quizzes where question_set_id = p_question_set_id
  ) then
    raise exception 'question_set_used';
  end if;

  select count(*) into v_question_count
    from public.set_questions
    where set_id = p_question_set_id;

  if v_question_count not between 5 and 30 then
    raise exception 'invalid_question_set';
  end if;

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
    (room_id, quiz_number, scoring_mode, question_count, answer_seconds,
     question_set_id)
    values
    (v_room_id, v_quiz_number, p_scoring_mode, v_question_count,
     p_answer_seconds, p_question_set_id);
end;
$$;

-- The questions of a room that may be seen right now ------------------------
--
-- Pass a quiz number for one quiz, or null for every quiz in the room (for
-- the results and the game night). A question is returned from its
-- countdown on (so phones can load it in time), and its correct answer from
-- its reveal on. Questions of earlier quizzes are returned in full.

create function public.get_questions(
  p_room_id uuid,
  p_quiz_number integer default null
)
returns table (
  quiz_number integer,
  question_number integer,
  text text,
  options text[],
  correct integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    q.quiz_number,
    sq.question_number,
    sq.text,
    sq.options,
    case
      when q.quiz_number < r.quiz_number
        or r.phase = 'results'
        or sq.question_number < r.question_number
        or r.phase = 'reveal'
      then sq.correct
    end
  from public.rooms r
  join public.quizzes q on q.room_id = r.id
  join public.set_questions sq on sq.set_id = q.question_set_id
  where r.id = p_room_id
    and (p_quiz_number is null or q.quiz_number = p_quiz_number)
    and (
      q.quiz_number < r.quiz_number
      or r.phase = 'results'
      or sq.question_number <= r.question_number
    )
  order by q.quiz_number, sq.question_number;
$$;

-- Who may call which function ------------------------------------------------

revoke execute on function
  public.start_quiz(uuid, text, integer, uuid),
  public.get_questions(uuid, integer)
  from public, anon, authenticated;

grant execute on function
  public.start_quiz(uuid, text, integer, uuid),
  public.get_questions(uuid, integer)
  to anon, authenticated;

-- The server checks that a request comes from the host of the room.
grant execute on function public.room_id_for_host(uuid) to service_role;
