import { CodeForm } from "./code-form";

// Phones: type the room code shown on the shared screen.
export default function EnterCodePage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-8 p-6">
      <h1 className="text-4xl font-black tracking-tight">Quizzle</h1>
      <CodeForm />
    </main>
  );
}
