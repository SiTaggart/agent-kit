---
name: ce-thermo-nuclear-code-quality-review
description: Run an extremely strict maintainability review for abstraction quality, giant files, and spaghetti-condition growth. Use for a thermo-nuclear code quality review, thermonuclear review, deep code quality audit, or especially harsh maintainability review.
---

# Thermo-Nuclear Code Quality Review

Review the selected diff without editing. Use the scope, evidence and
reproduction rules of [ce-review](../ce-review/SKILL.md). When invoked by
that review, return findings directly without invoking it again.

Look for a simpler design that preserves observable behavior. Trace ownership,
state transitions and call sites. Check whether a branch, wrapper or duplicate
representation could disappear. A large file merits a split when it couples
independent responsibilities. A line count alone is insufficient evidence.

For each finding, identify the changed location, a concrete maintenance or
correctness cost, the simpler alternative and its tradeoff. Distinguish
blocking defects from optional simplifications. If no change would improve
the resulting system, say so.
