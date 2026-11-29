// The 16 avatars a player can pick from. The database stores the index (0–15).

export const AVATARS = [
  { emoji: "🦊", name: "Fox" },
  { emoji: "🐼", name: "Panda" },
  { emoji: "🐸", name: "Frog" },
  { emoji: "🦁", name: "Lion" },
  { emoji: "🐯", name: "Tiger" },
  { emoji: "🐨", name: "Koala" },
  { emoji: "🐵", name: "Monkey" },
  { emoji: "🐧", name: "Penguin" },
  { emoji: "🐙", name: "Octopus" },
  { emoji: "🦉", name: "Owl" },
  { emoji: "🐢", name: "Turtle" },
  { emoji: "🦄", name: "Unicorn" },
  { emoji: "🐷", name: "Pig" },
  { emoji: "🐰", name: "Rabbit" },
  { emoji: "🐻", name: "Bear" },
  { emoji: "🐳", name: "Whale" },
] as const;

export type Avatar = (typeof AVATARS)[number];

export function getAvatar(index: number): Avatar {
  return AVATARS[index] ?? AVATARS[0];
}
