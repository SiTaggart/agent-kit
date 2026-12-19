---
name: git-commit-push-pr
description: Commit the requested changes, push the branch, and open a pull request. Use when the user asks to commit and create a PR, open a PR, or ship changes for review.
---

# Commit, Push, and Open a PR

This skill coordinates existing owners. Do not duplicate their commit-message
or PR-writing guidance.

## Workflow

1. Use a feature branch. For Linear work, retrieve the exact issue branch before editing. Ask if it is unavailable. Never push the default branch.
2. If the working tree has requested changes, run `git-commit`.
3. If the branch already has an open PR, push the current branch, report the PR
   URL, and stop. Do not rewrite its title or body unless the user asked for
   that.
4. For UI changes, capture useful visual evidence when supported. Report unavailable proof. Pause only when the user or project requires that evidence.
5. Run `pr-description` to generate the PR title and body. Pass it the
   screenshot path and useful alt text when one was captured.
6. Push the current branch with `git push -u origin HEAD`.
7. Create the PR with the generated title and body. Use a temporary body file
   with `gh pr create --title <title> --body-file <file>`. For a screenshot,
   also pass `--attach '<path>#<alt text>'` so GitHub CLI uploads it and rewrites
   the matching local Markdown image reference. If attachment is unavailable, omit the local image reference and report the gap. Honor the draft state required by the user, caller or repository.
8. Report the commit, pushed branch, and PR URL.

Preserve the user's requested scope throughout. Do not stage unrelated files,
force-push, merge, or enable auto-merge.
