import { getAvatar } from "@/lib/game/avatars";

/** One of the 16 avatars, by index. Size it with a text size class. */
export function PlayerAvatar({
  avatar,
  className = "",
}: {
  avatar: number;
  className?: string;
}) {
  const { emoji, name } = getAvatar(avatar);
  return (
    <span role="img" aria-label={name} className={`leading-none ${className}`}>
      {emoji}
    </span>
  );
}
