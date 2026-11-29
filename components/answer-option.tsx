import { OPTION_LABELS } from "@/lib/game/questions";

// Each of the four options has its own color and letter, on the shared screen
// and on phones, so players can match what they see.
const OPTION_COLORS = [
  "bg-rose-600",
  "bg-sky-600",
  "bg-amber-600",
  "bg-emerald-600",
] as const;

export function optionColor(index: number): string {
  return OPTION_COLORS[index] ?? OPTION_COLORS[0];
}

/**
 * The content of one option: its letter and text on its color.
 * "dimmed" fades it out, for example the wrong options at the reveal.
 */
export function AnswerOption({
  index,
  text,
  dimmed = false,
  className = "",
}: {
  index: number;
  text: string;
  dimmed?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center gap-4 rounded-2xl px-5 py-4 font-bold text-white transition-opacity ${optionColor(
        index,
      )} ${dimmed ? "opacity-25" : ""} ${className}`}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-black/20">
        {OPTION_LABELS[index]}
      </span>
      <span className="text-left">{text}</span>
    </div>
  );
}
