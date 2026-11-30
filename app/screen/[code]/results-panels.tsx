import type { ReactNode } from "react";
import { PlayerAvatar } from "@/components/player-avatar";
import type { Award } from "@/lib/game/awards";
import type { GameNightResult } from "@/lib/game/game-night";
import { getQuestion } from "@/lib/game/questions";
import type { PlayerResult } from "@/lib/game/scoring";
import type { Quiz } from "@/lib/supabase/game";
import type { Player } from "@/lib/supabase/lobby";

// The three panels the shared screen shows after a quiz.

const SCORING_LABELS = { most_correct: "Most correct", speed: "Speed" };

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function Panel({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-8">
      <header className="flex items-end justify-between gap-6">
        <h1 className="text-6xl font-black">{title}</h1>
        {subtitle && <p className="text-xl opacity-70">{subtitle}</p>}
      </header>
      {children}
    </section>
  );
}

function Row({
  place,
  player,
  children,
}: {
  place: number;
  player: Player;
  children: ReactNode;
}) {
  return (
    <li
      className={`flex items-center gap-6 rounded-2xl px-6 py-4 text-2xl ${
        place === 1 ? "bg-violet-600 text-white" : "bg-foreground/5"
      }`}
    >
      <span className="w-12 text-right text-4xl font-black tabular-nums">
        {place}
      </span>
      <PlayerAvatar avatar={player.avatar} className="text-5xl" />
      <span className="flex-1 truncate font-bold">{player.nickname}</span>
      {children}
    </li>
  );
}

/** This quiz: place, correct answers, and time or points. */
export function QuizLeaderboard({
  quiz,
  ranked,
  counted,
  playersById,
}: {
  quiz: Quiz;
  ranked: PlayerResult[];
  /** Questions that count (not voided). */
  counted: number;
  playersById: Map<string, Player>;
}) {
  const voided = quiz.question_count - counted;
  return (
    <Panel
      title="Results"
      subtitle={`${SCORING_LABELS[quiz.scoring_mode]} · ${quiz.question_count} questions${
        voided > 0 ? ` (${voided} voided)` : ""
      }`}
    >
      <ol className="flex flex-col gap-3">
        {ranked.map((result) => {
          const player = playersById.get(result.playerId);
          if (!player) return null;
          return (
            <Row key={result.playerId} place={result.place} player={player}>
              <span className="tabular-nums">
                {result.correctCount}/{counted} correct
              </span>
              <span className="w-40 text-right font-bold tabular-nums">
                {quiz.scoring_mode === "speed"
                  ? `${result.points.toLocaleString("en")} pts`
                  : formatSeconds(result.correctTimeMs)}
              </span>
            </Row>
          );
        })}
      </ol>
    </Panel>
  );
}

/** Names of one or more players, for example "Anna and Bob". */
function names(playerIds: string[], playersById: Map<string, Player>): string {
  const list = playerIds
    .map((id) => playersById.get(id)?.nickname)
    .filter((name): name is string => name !== undefined);
  return list.length <= 1
    ? (list[0] ?? "")
    : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

function AwardCard({
  icon,
  title,
  winner,
  detail,
}: {
  icon: string;
  title: string;
  winner: string;
  detail: string;
}) {
  return (
    <li className="flex items-center gap-6 rounded-2xl bg-foreground/5 px-6 py-5">
      <span className="text-6xl" aria-hidden="true">
        {icon}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-lg font-semibold uppercase tracking-widest opacity-60">
          {title}
        </p>
        <p className="truncate text-3xl font-black">{winner}</p>
        <p className="text-xl opacity-80">{detail}</p>
      </div>
    </li>
  );
}

/** Fastest answer, longest streak, most missed question, only one right. */
export function AwardsPanel({
  awards,
  playersById,
}: {
  awards: Award[];
  playersById: Map<string, Player>;
}) {
  return (
    <Panel title="Awards">
      <ul className="grid gap-4 lg:grid-cols-2">
        {awards.map((award) => {
          switch (award.kind) {
            case "fastest":
              return (
                <AwardCard
                  key="fastest"
                  icon="⚡"
                  title="Fastest correct answer"
                  winner={names(award.playerIds, playersById)}
                  detail={`${formatSeconds(award.elapsedMs)} on question ${
                    award.questionNumber + 1
                  }`}
                />
              );
            case "streak":
              return (
                <AwardCard
                  key="streak"
                  icon="🔥"
                  title="Longest streak"
                  winner={names(award.playerIds, playersById)}
                  detail={`${award.length} correct in a row`}
                />
              );
            case "most_missed":
              return (
                <AwardCard
                  key="most_missed"
                  icon="🤯"
                  title="Most missed question"
                  winner={
                    getQuestion(award.questionNumber)?.text ??
                    `Question ${award.questionNumber + 1}`
                  }
                  detail={`${award.missed} of ${award.players} missed it`}
                />
              );
            case "only_one_right":
              return (
                <AwardCard
                  key={`only-${award.playerId}`}
                  icon="🦉"
                  title="The only one right"
                  winner={names([award.playerId], playersById)}
                  detail={`on question ${award.questionNumbers
                    .map((number) => number + 1)
                    .join(", ")}`}
                />
              );
          }
        })}
      </ul>
    </Panel>
  );
}

/** All quizzes in this room so far, by placement points. */
export function GameNightPanel({
  ranked,
  quizCount,
  playersById,
}: {
  ranked: GameNightResult[];
  quizCount: number;
  playersById: Map<string, Player>;
}) {
  return (
    <Panel
      title="Game night"
      subtitle={`${quizCount} quizzes · placement points 10/8/6/5/4/3/2/1`}
    >
      <ol className="flex flex-col gap-3">
        {ranked.map((result) => {
          const player = playersById.get(result.playerId);
          if (!player) return null;
          const share =
            result.questionCount > 0
              ? Math.round((100 * result.correctCount) / result.questionCount)
              : 0;
          return (
            <Row key={result.playerId} place={result.place} player={player}>
              <span className="tabular-nums">
                {result.correctCount} correct ({share}%)
              </span>
              <span className="w-28 text-right font-bold tabular-nums">
                {result.points} pts
              </span>
            </Row>
          );
        })}
      </ol>
    </Panel>
  );
}
