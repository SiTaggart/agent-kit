# Worktree thread contract

Use `t3_thread_launch` in the target project. Set `workspaceStrategy.type`
to `worktree` and `workspaceStrategy.branch` to the exact Linear branch.
Use the requested base when there is one. For independent work, use
`origin/<default branch>` with `startFromOrigin: true`. For stacked work, use the
dependency branch with `startFromOrigin: false`. Omit `modelSelection` and effort
overrides.

T3 puts each launched thread in the controller's group, and makes that group if
there is none. After the launches, check this with `t3_thread_list`. Use
`t3_thread_group` with the controller's exact group only for a thread that has
no group.

For new threads, replacements and retries, send the filled template as
plain text in `message`. Keep the command on the first line. Codex needs
the plugin-qualified name shown below. For Claude Code replace that line
with `/p3stack:poteto-mode`. For Antigravity use `/poteto-mode`.

## Launch prompt

```text
$p3stack:poteto-mode

Outcome: <accepted outcome>
Linear issue: <identifier and URL>
Exact branch: <branch name from Linear>
Acceptance criteria: <observable results>
Scope boundaries: <included and excluded work>
Dependencies: <required base or prior work, if any>
Required proof: <focused checks and real-surface proof where applicable>

Select the Poteto Mode playbook and name it in your first update. If the
skill is unavailable, stop and report the blocker. Verify the branch before
editing and follow repository instructions. Own delivery through the pull
request, CI and review. Leave merging to the user.

Report at handoff, when blocked, or when asked:
Stage: <task-running|verification|pr-open|ci-review|merge-ready>
Ticket: <Linear issue and current status>
Branch: <exact branch and whether it is pushed>
PR: <URL and current state, or none>
Completed: <concise completed work>
Proof: <local checks, browser or backend evidence, CI, and gaps>
Review: <results, open findings, and reasons for skipped checks>
Blocked on: <specific blocker, or none>
Next: <single next action>
Needs from controller: <decision or action, or none>
```
