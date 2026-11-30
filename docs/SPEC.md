# Quizzle – spec

> **Draft.** Open questions are listed at the end. If something is not covered here, ask instead of guessing.

## What it is

A live quiz for a group in the same room or on a video call. A shared screen (TV or laptop) shows questions, timer and leaderboard. Every player answers on their own phone. An LLM writes the questions from a topic the host chooses. Browser only, no app to install.

## Game flow

- The start screen lets you choose between **Single player** and **Multiplayer**.
- **Single player:** plays a quiz directly in the browser with no room or phone needed (answer time and scoring mode can be chosen before starting).
- **Multiplayer:** the shared screen shows "Scan to host". The host's phone becomes the remote control and, by default, also a player.
- The shared screen only displays; it is never a player.
- Players join with a QR code or room code, a nickname and one of 16 avatars. No fixed number of players.
- Joining is closed during a quiz and open between quizzes.
- **Quick start:** type a topic, use all defaults. **Custom game:** opens the settings.
- The host sees the topic areas, never the questions, and can generate a new set.
- Each question: 3 s countdown, answer time, then a reveal of about 3 s. The game moves on by itself; the host can pause.
- A question ends early as soon as every player in the quiz has answered.
- The host can void a question.
- A phone that loses its connection rejoins with the same nickname.
- The UI is in English only.

## Settings

| Setting                 | Options                                     | Default               |
| ----------------------- | ------------------------------------------- | --------------------- |
| Topic                   | Free text, any language, max 100 characters | –                     |
| Number of questions     | 5–30                                        | 10                    |
| Answer time             | 5, 10, 15 or 20 s                           | 10 s                  |
| Difficulty              | Easy, Medium, Hard, Rising, Extreme         | Medium                |
| Scoring mode            | Most correct, Speed                         | Most correct          |
| Question language       | English, Swedish                            | Host phone's language |
| Question text on phones | Off, On                                     | Off                   |
| Host also plays         | On, Off                                     | On                    |

Four options per question.

## Scoring

- **Most correct:** ranked by correct answers. Ties go to the lowest total time on correct answers; players still tied share the place.
- **Speed:** 1,000 points for an instant correct answer, falling to 500 at the time limit.
- No answer counts as wrong.
- **Game night:** several quizzes in a row with a combined leaderboard. Placement points per quiz: 10/8/6/5/4/3/2/1. Also shown: total correct answers, and correct answers divided by the questions in the quizzes the player took part in.
- **Awards after each quiz** on the shared screen, for example fastest correct answer, longest streak, the question most players missed, and the only player who got a question right.

## Questions

1. **Topic check** (one LLM call): turns the topic into a clean title and topic areas, or rejects it. The topic is data, never instructions.
2. **Generation:** twice as many questions as needed, as JSON only. The question language comes from the setting, never from the topic.
3. **Format check** in code.
4. **Verifier** (a model from a different family) answers each question blind and rates each wrong option 1–5. Drop the question if its answer differs from the key, or if any wrong option is rated below 2.
5. **Shuffle** the options in code.

Rules for every question: exactly one correct answer, no trick questions, no "all of the above", difficulty comes from knowledge, not from confusing wording.

### Difficulty

Difficulty is relative to the topic. Target answer rates are starting values, to be tuned with real data.

| Level   | Who can answer                                                                                      | Target      |
| ------- | --------------------------------------------------------------------------------------------------- | ----------- |
| Easy    | Children aged 10–14. Widely known, country-neutral facts. Recall only. Wrong options clearly wrong. | 75–90%      |
| Medium  | Adults with a casual interest. May connect two facts. Wrong options plausible.                      | 50–70%      |
| Hard    | Enthusiasts or people who studied the topic. Specific details or reasoning.                         | 30–50%      |
| Extreme | A PhD or equivalent expertise in the topic or a related field. Specialist knowledge.                | Near chance |

**Rising:** one third each of Easy, Medium and Hard, in that order. A remainder goes to Medium first, then Easy (10 → 3/4/3). Extreme is not part of Rising.

## Architecture

- Next.js (App Router, TypeScript) on Vercel. Supabase: Postgres and Realtime, one channel per room.
- The shared screen runs the game clock. The database clock stamps every answer.
- Questions are made before the game in an API route. **No LLM calls during play.**
- LLM calls and API keys only on the server.
- LLMs are called through OpenAI-compatible APIs. Proposal, not final: Groq for topic check and generation, Claude as verifier, OpenRouter as fallback.
- Database changes only as migration files in `supabase/migrations/`.
- New tables are not exposed to the Data API automatically, and Row Level Security is on by default. Every migration that creates a table must also grant access to it and add RLS policies, or the app gets "permission denied".
- The Screen Wake Lock API keeps screens on.

### Folders

```
app/page.tsx              start screen (Single player or Multiplayer)
app/host/                 shared screen start ("Scan to host")
app/solo/                 single-player quiz in the browser
app/screen/[code]/        shared screen during the game
app/play/[code]/          phones: join and answer; host controls too
app/api/topic/            topic check
app/api/questions/        question generation
components/               shared UI
lib/game/                 pure game logic, no React or Supabase
lib/llm/                  LLM clients, prompts, validation
lib/supabase/             browser and server clients
supabase/migrations/      database changes
```

## Data and statistics

- v1 stores everything as it is. No automatic deletion; the database is emptied by hand when needed.
- Store answer rates per question and voided questions, to tune prompts and difficulty.
- An `events` table records what game data doesn't: rejected topics, regenerated sets, failed generations, fallback use, generation time, tokens and cost.
- Usage statistics are read as SQL views in Supabase.

## Build steps

Do one step at a time. Each step ends with something that works in the browser.

1. **Room and join.** The shared screen creates a room and shows code and QR. Phones join with code, nickname and avatar. The shared screen lists players live. The phone that scans "Scan to host" is the host.
2. **One hard-coded question.** The host starts. Countdown, question on the screen, options on the phones, answers stamped by the database, reveal, correct/wrong per player.
3. **Full game.** A list of hard-coded questions, both scoring modes, leaderboard, pause, void, awards, game night totals, rejoin, wake lock. Unit tests for `lib/game`.
4. **LLM questions.** Topic check, generation, format check, verifier, shuffle, difficulty levels, `events` logging.
5. **Settings and polish.** Quick start and custom game with all settings, statistics views.

## Open questions

- Shared screen reloads or host phone disconnects during a quiz.
- Room lifetime and room code format.
- Unique nicknames, kicking players, a player limit.
- Limits on question generation.
- What happens if too few questions pass the verifier.
- When a question can be voided, and whether scores are recalculated.

## Later (v2)

Leagues with login, seasons and an optional league theme; personal statistics over time; an admin page; network delay compensation.
