import type { ReactNode } from "react";

/** A short message in the middle of the screen, for loading and errors. */
export function CenteredMessage({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-bold">{title}</h1>
      {children && <div className="text-lg opacity-70">{children}</div>}
    </main>
  );
}
