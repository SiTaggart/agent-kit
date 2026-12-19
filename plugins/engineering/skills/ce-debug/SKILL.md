---
name: ce-debug
description: 'Find root causes and fix bugs. Use for errors, failing tests, issue repros, stack traces, "debug this", or "why is this failing".'
argument-hint: "[issue reference, error message, test path, or description of broken behavior]"
---

# Diagnose and fix bugs

Investigate the reported symptom. A request to explain or reproduce ends
with evidence. A request to fix includes implementation and verification.
Commit, push, open a PR or close a tracker issue only within the requested
scope. Creating a branch does not change that scope.

## Establish the cause

Use the failing test, report or relevant logs to reproduce the symptom.
For difficult cases, use the [investigation techniques](references/investigation-techniques.md) and [common pitfalls](references/anti-patterns.md). Compare expected and actual behavior. Trace the failing input to the first
incorrect decision. For uncertain links, predict a second observation and
check it. If the prediction fails, revise the explanation. Distinguish setup
failures and environment differences from product behavior.

Report what you could reproduce, the cause with source locations, and the
regression check that would catch it. State uncertainty when evidence is
missing. Ask only if competing interpretations change the intended behavior.

## Fix and verify

Preserve existing work and follow the project's branch policy before edits.
For Linear work use the exact issue branch. Reuse a failing test or add a
focused regression case and confirm why it fails. Correct the cause, rerun
the case and check adjacent behavior. If the fix fails, revisit the evidence.

When a repeated pattern warrants broader protection, consult
[defense in depth](references/defense-in-depth.md). Keep changes within
scope. Explain any wider design decision before expanding the fix.

Report the user-visible result, proof and remaining limitations. If shipping
was requested, use the installed Git workflow and preserve the requested
draft state. Include tracker closure syntax only when closure is intended.
