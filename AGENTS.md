# Instructions for AI coding agents

- Follow the rules in [CONTRIBUTING.md](CONTRIBUTING.md). `SETUP.md` is for humans and can be ignored.
- Keep each change small and limited to the task. Don't touch unrelated files.
- Never read, print or commit `.env.local` or any other secret.
- In every pull request description, explain what you changed and why, in plain language for a beginner.
- Keep the Next.js block below: `next dev` re-adds it.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
