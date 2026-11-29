// Pure game logic and sample questions for single-player mode.
// No React or Supabase imports here (see docs/SPEC.md).

export type ScoringMode = "most_correct" | "speed";

export const ANSWER_TIME_OPTIONS = [5, 10, 15, 20] as const;
export type AnswerTimeSeconds = (typeof ANSWER_TIME_OPTIONS)[number];

export const DEFAULT_ANSWER_TIME: AnswerTimeSeconds = 10;
export const DEFAULT_SCORING_MODE: ScoringMode = "most_correct";
export const COUNTDOWN_SECONDS = 3;

export type SoloQuestion = {
  id: string;
  prompt: string;
  options: readonly [string, string, string, string];
  correctIndex: number;
};

export type SoloAnswer = {
  questionId: string;
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  elapsedMs: number;
  points: number;
};

export type SoloSummary = {
  totalQuestions: number;
  correctCount: number;
  totalPoints: number;
  totalCorrectTimeMs: number;
  longestStreak: number;
};

// Built-in general-knowledge questions used until LLM generation is added.
export const SAMPLE_QUESTIONS: readonly SoloQuestion[] = [
  {
    id: "q1",
    prompt: "Which planet is known as the Red Planet?",
    options: ["Mars", "Venus", "Mercury", "Jupiter"],
    correctIndex: 0,
  },
  {
    id: "q2",
    prompt: "What is the chemical symbol for gold?",
    options: ["Ag", "Au", "Gd", "Go"],
    correctIndex: 1,
  },
  {
    id: "q3",
    prompt: "Which country is home to the Great Barrier Reef?",
    options: ["Indonesia", "New Zealand", "Australia", "Philippines"],
    correctIndex: 2,
  },
  {
    id: "q4",
    prompt: "How many sides does a regular hexagon have?",
    options: ["Five", "Six", "Seven", "Eight"],
    correctIndex: 1,
  },
  {
    id: "q5",
    prompt: "Who painted the Mona Lisa?",
    options: [
      "Michelangelo",
      "Raphael",
      "Leonardo da Vinci",
      "Sandro Botticelli",
    ],
    correctIndex: 2,
  },
  {
    id: "q6",
    prompt: "What is the largest ocean on Earth?",
    options: [
      "Atlantic Ocean",
      "Indian Ocean",
      "Southern Ocean",
      "Pacific Ocean",
    ],
    correctIndex: 3,
  },
  {
    id: "q7",
    prompt: "In which year did humans first land on the Moon?",
    options: ["1965", "1969", "1971", "1973"],
    correctIndex: 1,
  },
  {
    id: "q8",
    prompt: "Which gas makes up most of Earth's atmosphere?",
    options: ["Oxygen", "Carbon dioxide", "Nitrogen", "Argon"],
    correctIndex: 2,
  },
  {
    id: "q9",
    prompt: "What is the capital city of Japan?",
    options: ["Kyoto", "Osaka", "Seoul", "Tokyo"],
    correctIndex: 3,
  },
  {
    id: "q10",
    prompt: "Which instrument has 88 keys on a standard full-size model?",
    options: ["Harpsichord", "Piano", "Accordion", "Pipe organ"],
    correctIndex: 1,
  },
];

/**
 * Speed scoring from docs/SPEC.md:
 * 1,000 points for an instant correct answer, falling linearly to 500 at the
 * time limit. Wrong answers and timeouts score 0.
 */
export function calculateSpeedPoints(
  isCorrect: boolean,
  elapsedMs: number,
  timeLimitMs: number,
): number {
  if (!isCorrect || timeLimitMs <= 0) return 0;
  const clamped = Math.min(Math.max(elapsedMs, 0), timeLimitMs);
  const ratio = 1 - clamped / timeLimitMs;
  return Math.round(500 + 500 * ratio);
}

/** Returns a copy of the questions with each question's options shuffled. */
export function prepareQuestions(
  questions: readonly SoloQuestion[],
): SoloQuestion[] {
  return questions.map((question) => {
    const indexed = question.options.map((text, index) => ({
      text,
      isCorrect: index === question.correctIndex,
    }));

    for (let i = indexed.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
    }

    const options = indexed.map((item) => item.text) as [
      string,
      string,
      string,
      string,
    ];
    const correctIndex = indexed.findIndex((item) => item.isCorrect);

    return {
      id: question.id,
      prompt: question.prompt,
      options,
      correctIndex,
    };
  });
}

export function summarizeSoloRun(answers: readonly SoloAnswer[]): SoloSummary {
  let correctCount = 0;
  let totalPoints = 0;
  let totalCorrectTimeMs = 0;
  let currentStreak = 0;
  let longestStreak = 0;

  for (const answer of answers) {
    if (answer.isCorrect) {
      correctCount += 1;
      totalPoints += answer.points;
      totalCorrectTimeMs += answer.elapsedMs;
      currentStreak += 1;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
    } else {
      currentStreak = 0;
    }
  }

  return {
    totalQuestions: answers.length,
    correctCount,
    totalPoints,
    totalCorrectTimeMs,
    longestStreak,
  };
}
