# Worktree thread contract

Send only the contents of the block as the first message. Fill in the
issue details. Choose the first line for the host running the issue thread.

- Codex uses `$poteto-mode`.
- Claude Code uses `/p3stack:poteto-mode`.
- Antigravity uses `/poteto-mode`.

Keep the command alone on line one. Omit file paths and instructions to read
plugin Markdown. Let the installed skill load its own instructions.

## Launch prompt

```text
$poteto-mode

Outcome: <accepted outcome>
Linear issue: <identifier and URL>
Exact branch: <branch name from Linear>
Acceptance criteria: <observable results>
Scope boundaries: <included and excluded work>
Dependencies: <required base or prior work, if any>
Required proof: <focused checks and real-surface proof where applicable>

Run the Poteto Mode playbook for this issue in this thread. If you cannot
invoke the installed skill, stop and report the blocker before editing.
Follow repository instructions and verify the branch before editing.
Own implementation, verification, review, and fixes.

After verification, push the branch and open or update a draft pull request.
Follow CI and review feedback. Stop at draft-ready. Never mark it ready for
review, merge it, enable auto-merge, or use a merge queue.

Report at handoff, when blocked, or when asked:
Stage: <task-running|verification|pr-open|ci-review|draft-ready>
Ticket: <Linear issue and current status>
Branch: <exact branch and whether it is pushed>
PR: <URL and draft state, or none>
Completed: <concise completed work>
Proof: <local checks, browser or backend evidence, CI, and gaps>
Review: <results, open findings, and reasons for skipped checks>
Blocked on: <specific blocker, or none>
Next: <single next action>
Needs from controller: <decision or action, or none>
```
