# Contributing to Quizzle

## Rules

1. **Never commit secrets.** API keys and passwords go in `.env.local` only, which Git ignores. Variables starting with `NEXT_PUBLIC_` are sent to the browser, so never put a secret in one. If a secret is pushed by mistake, tell the maintainer right away so it can be replaced – deleting the commit is not enough, because the repo is public.
2. **Every change goes through a branch and a pull request.** `main` is protected, and only the maintainer merges.
3. **One pull request does one thing.** Small pull requests are quicker to review, cause fewer merge conflicts and are easy to undo.
4. **Don't commit code you can't explain.** This applies just as much to code from an AI tool. Read the diff before you commit.
5. **Stuck? Ask early.** Ask in the group and include the error message or a screenshot.

## Workflow

```powershell
git checkout main
git pull                            # get the latest code
git checkout -b feature/short-name  # new branch for your change
# ...write code...
git add .
git commit -m "Anything that helps you"
git push -u origin feature/short-name
```

Then open the link that `git push` prints and create a pull request.

- **Branch names:** `feature/…`, `fix/…` or `docs/…`.
- **Pull request title:** short, in English and in the imperative, for example `feat: add join screen`. Only the title reaches `main`, because pull requests are squash merged.
- **Get the latest `main` into your branch:** `git fetch` and then `git merge origin/main`. If there are merge conflicts, VS Code shows them – ask if you're unsure (rule 5).
- **After your pull request is merged:** `git checkout main`, `git pull`, then `git branch -D feature/short-name`. Git doesn't see a squash-merged branch as merged, so `-d` refuses.
- **Language:** code, comments, docs and pull requests are in English.
