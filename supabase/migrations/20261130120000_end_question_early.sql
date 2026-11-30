-- End a question as soon as every player has answered it, instead of
-- waiting for the answer time to run out.
--
-- submit_answer() does it: when the answer it saves is the last one
-- missing, it moves the room on to 'reveal' in the same transaction. The
-- shared screen and the phones follow the room update as usual, and the
-- screen's clock goes on with the reveal.
--
-- Every player in the room when the quiz started counts (joining is closed
-- during a quiz). A player who left without answering keeps the question
-- open until the time runs out, as before.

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
  v_players integer;
  v_answers integer;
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

  -- "for update" (it was "for share") lets only one answer per room in at a
  -- time. Then the count below always sees the answers saved before it, so
  -- when the last two players answer at the same moment, the second one
  -- still ends the question. It also makes the shared screen (and the host)
  -- wait with closing, pausing or voiding the question until this answer is
  -- saved. Each answer holds the lock only for a few milliseconds.
  select * into v_room
    from public.rooms
    where id = v_player.room_id
    for update;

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

  -- Everyone who was in the room when the quiz started.
  select count(*) into v_players
    from public.players p
    join public.quizzes q
      on q.room_id = p.room_id and q.quiz_number = v_room.quiz_number
    where p.room_id = v_room.id
      and p.joined_at <= q.started_at;

  select count(*) into v_answers
    from public.answers a
    where a.room_id = v_room.id
      and a.quiz_number = v_room.quiz_number
      and a.question_number = v_room.question_number;

  if v_answers >= v_players then
    update public.rooms
      set phase = 'reveal'
      where id = v_room.id;
  end if;

  return v_answered_at;
end;
$$;
