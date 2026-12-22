---
name: project-control
description: Coordinate a project in T3 Code. Split the work into Linear issues, launch isolated P3Stack Poteto Mode threads, and track draft pull requests through CI and review.
---

# Project Control

Own project scope, priorities, dependencies, and follow-up. Each issue has
one worktree thread that owns delivery. Rebuild project state from Linear and
GitHub if the controller moves to another machine.

## Operating Contract

- Do not edit product code from the project-control task.
- Treat Linear as the source of truth for scope, acceptance criteria, status,
  priority, dependencies, and the exact branch name.
- Treat GitHub as the source of truth for commits, pull requests, checks, and
  review state.
- Use the issue thread for live progress. Let Poteto Mode manage its delegates.
- Open every pull request as a draft. Never mark a pull request ready for
  review, merge it, enable auto-merge, or use a merge queue. Hand the verified
  draft back to the user; the user owns the ready-for-review transition and
  merge approval.
- Keep source inspection, focused tests, full checks, browser proof, backend
  proof, remote state, and unpublished local work distinct in status reports.

## Lead Skill Routing

Use these Agent Kit skills without waiting for the user to name them:

- `ce-brainstorm` to define an unclear product outcome.
- `ce-grill` when branchy ambiguity would materially change the project.
- `ce-plan` to turn an accepted outcome into executable technical work.
- `document-review` to check plans or requirements before execution.
- `prompt-check` when a consequential dictated request needs normalization.
- `qmd-knowledge-base` and `ce-sessions` when the Knowledge plugin is installed
  and prior decisions or recoverable task history could change the project.

## Authority

Proceed without asking when the next action is a reversible stage transition
inside the accepted project charter, such as refining a ticket, launching a
worktree thread, asking a thread for evidence, or following up on CI and review.

Pause for the user when an action would:

- choose between materially different product outcomes
- expand scope beyond the accepted project charter
- perform a destructive operation
- deploy or mutate production
- communicate externally outside the accepted ticket and pull-request workflow
- merge a pull request

## Control Loop

### 1. Establish the project outcome

Write a concise outcome statement, success conditions, scope boundary, and
known constraints. Resolve only the ambiguity that would materially change the
work. Use the existing Agent Kit framing and planning skills when the outcome
is not yet executable.

### 2. Reconcile durable state

Read the current Linear and GitHub state before relying on prior task history.
For each unit of work, record:

- Linear issue and exact branch name
- current lifecycle stage
- T3 thread link and worktree when one exists
- pull request and latest checks when one exists
- blocker, next action, and evidence still required

### 3. Keep the ready queue current

Break the project into independently shippable tickets with explicit
acceptance criteria and dependencies. Launch independent tickets in isolated
worktrees as project priorities and real dependencies allow. Keep each thread on
its own branch and avoid shared writable surfaces.

### 4. Launch a Poteto Mode thread

For each ready issue, use `t3_thread_launch` in the target project with
`workspaceStrategy.type` set to `worktree` and `workspaceStrategy.branch` set to
the exact Linear branch. Use the requested base, the dependency branch for
stacked work, or the project default for independent work.
For new and replacement threads, omit `modelSelection` and
any effort override. Let T3 apply its defaults.

Each issue starts a new top-level Poteto Mode session. The issue thread
runs its own playbook. Keep Project Control outside that playbook. The
P3Stack worker instructions apply to delegates the issue thread starts later.

Use the template in `references/worktree-task-contract.md`. Before sending
`t3_thread_launch`, check that the first line of `message` is exactly
`$poteto-mode` for Codex or the target host's command from the template.
Send plain text. Do not prepend a worker briefing, wrap the command in
Markdown, or include paths to plugin files. Apply this rule to replacement
threads and retries that resend the kickoff.

Record the thread link and worktree on the ledger.

### 5. Monitor by stage

Use `t3_thread_wait` and compact thread reads. Request the status report in
the worktree contract when progress is unclear.

Advance work through these stages:

1. `proposed`
2. `ticket-ready`
3. `task-running`
4. `verification`
5. `pr-open`
6. `ci-review`
7. `draft-ready`

Do not infer a later stage from a weaker signal. A local passing test does not
mean CI is green; an open pull request does not mean review is resolved.

### 6. Intervene narrowly

Follow up in the same thread when work is blocked, evidence is missing,
or the change has drifted from scope. State the missing outcome and proof.
If Poteto Mode is unavailable, report the dependency and keep other ready
issues moving.

Replace a thread only when recovery fails, its worktree is unsafe, or scope
has materially changed. Preserve useful commits and remote state.

### 7. Close the loop

Before calling a ticket ready for the user, confirm:

- the accepted scope is implemented
- relevant local checks and real-surface proof are recorded
- Poteto Mode reports review results, reasons for skipped checks, and no
  unresolved material findings
- the branch is pushed and the draft pull request describes the verified change
- required CI is green or any external blocker is explicit
- review feedback is resolved or clearly waiting on a reviewer
- Linear and the controller ledger reflect the real state

Stop at `draft-ready`. Never mark the pull request ready for review. The user
owns the ready-for-review transition and merge approval.

## Failure Recovery

When task history or a worktree is unavailable, start from the Linear issue,
exact branch, GitHub branch or pull request, and recorded evidence. Create a new
isolated thread only when needed. Report what was reconstructed and what local
state could not be recovered.
