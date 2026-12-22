---
name: project-control
description: Coordinate a project in T3 Code. Split the work into Linear issues, launch isolated P3Stack Poteto Mode threads, and track delivery across threads.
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
- Poteto Mode owns implementation, verification, pull requests, CI and review.
  The user owns merging. Never merge, enable auto-merge or use a merge queue.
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

Launch each ready issue as an independent top-level thread using the
[worktree thread contract](references/worktree-task-contract.md). The issue
thread owns its Poteto Mode playbook and delegates. Use T3’s default model
and effort. Record the thread link and worktree in the ledger.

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
7. `merge-ready`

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

Record `merge-ready` when the issue thread has verified the acceptance
criteria, required GitHub checks have passed and no blocking review findings
remain. Until then, record any blocker and the next action. Reconcile Linear
and the ledger with GitHub. Hand the verified pull request to the user.

## Failure Recovery

When task history or a worktree is unavailable, start from the Linear issue,
exact branch, GitHub branch or pull request, and recorded evidence. Create a new
isolated thread only when needed. Report what was reconstructed and what local
state could not be recovered.
