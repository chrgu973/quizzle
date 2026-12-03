-- The setting "Question text on phones" (see "Settings" in docs/SPEC.md):
-- whether phones show the question text above the options, for players who
-- can't see the shared screen well. Off by default, as in the spec.
--
-- It is saved with the quiz, so every phone can read it. It only changes
-- what phones show: the text itself is already given to phones from the
-- countdown on by get_questions(), and the correct answer stays hidden
-- until the reveal either way.

alter table public.quizzes
  add column question_text_on_phones boolean not null default false;

-- start_quiz gets the setting as one more parameter ------------------------

drop function public.start_quiz(uuid, text, integer, uuid);

create function public.start_quiz(
  p_player_token uuid,
  p_scoring_mode text,
  p_answer_seconds integer,
  p_question_set_id uuid,
  p_question_text_on_phones boolean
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
    or p_question_text_on_phones is null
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
     question_set_id, question_text_on_phones)
    values
    (v_room_id, v_quiz_number, p_scoring_mode, v_question_count,
     p_answer_seconds, p_question_set_id, p_question_text_on_phones);
end;
$$;

-- Who may call it ------------------------------------------------------------

revoke execute on function
  public.start_quiz(uuid, text, integer, uuid, boolean)
  from public, anon, authenticated;

grant execute on function
  public.start_quiz(uuid, text, integer, uuid, boolean)
  to anon, authenticated;
