---
name: code-like-liran
description: Write or review small, evidence-backed Python changes in Spade with a focused pass on data assumptions and code shape. Use for Dataset Router, ClickHouse readers, feeds, Like Day, and Python diffs that add abstractions, guards, or data assumptions.
---

# Code like Liran

The goal is a small diff whose behavior a reviewer can predict from the existing contract. Simplicity comes from understanding the data and callers, not deleting checks until the code looks short. Follow the repo's instructions. Use `spade-python-taste` when available for detailed Spade conventions; this skill is the decision and evidence pass.

## Before changing code

- **Say exactly what is wrong.** Trace one real caller through the existing helper or route to the result it consumes. Identify what currently happens, what should happen, and what must not change. If the PR prose and code imply different behavior, resolve that before editing.
- **Read the nearest working peer.** Prefer the repository’s ordinary registration, reader, or service path. If the peer almost solves it, explain the concrete difference before introducing a new helper, wrapper, service, or fallback. Reuse a shared rule where it already lives; keep a one-off operation at its call site unless naming a real concept makes it clearer.
- **For a dataset change, inspect actual rows.** Inspect the table definition, ingestion and reader, then a bounded, authorized sample. For ambiguity, include an example that distinguishes the explanations, such as one timestamp with two contingencies or forecast runs. State the row key, what a selector identifies, where cadence or vintage comes from, and whether null, duplicate, or missing rows are real. A column in a storage sort key is a lead, not a reason to expose it as a series selector. If data access is unavailable, use a representative fixture and state what it cannot prove; don't guess or call it runtime validation.

## Shape the change

- **Model the thing, not the checks around it.** If the feature is a start plus duration, use that rather than two independently ordered offsets, provided it keeps the actual product contract. Preserve inclusive/exclusive boundaries and validate duration limits where input enters.
- **Trust a proven internal invariant.** If every construction path gives you a date, use the date. Don't add a cast, fallback, or second parse for a state the type and callers cannot produce. If an API, feed, or stored record really can violate the invariant, validate at that boundary and test it. Don't turn a failure into empty data or a default just to keep moving.
- **Small means one behavioral change.** Fix the contract at its owner. Leave unrelated cleanup, catalog-wide reclassification, or a new abstraction out of the patch. If schema support, dataset changes, and UI uptake can be reviewed separately, separate them, but don't leave a broken intermediate state. Don't invent extra scope to make the solution look complete.

## Review and prove it

- For a bug, make one focused test fail before and pass after where practical. Assert the caller-visible value, rows, or error, not the helper call sequence. Don't lock a deliberately extensible field into a test-only allowlist.
- Exercise the real changed seam when available: reader plus router for series identity, or typed inputs plus the existing ranking path for date windows. Keep legitimate empty results, expected invalid input, and unexpected failures distinct. Run the relevant repo checks and report anything skipped.
- Read the final diff like a reviewer. For each changed guard, helper, or fallback, name the caller, input, or behavior it earns its place for. Remove what cannot be defended. Check that the description matches the implementation and evidence.
- Hand back four short facts: **behavior changed**, **existing path reused**, **proof and command**, **remaining uncertainty**. Link the actual diff if one exists. Review mode reports findings with file/line and a concrete failure case; don't edit unless asked.

## Calibration examples

- **Rolling windows:** Use an existing duration helper to derive the other bound rather than rechecking two independently ordered offsets. A validated date doesn't need a fallback; an exclusive end and a history cap still need to hold.
- **Dataset cadence:** A point-in-time reading can still have a regular cadence. Check schema, rows, and ingestion to prove separately what the timestamp means and whether frequency describes the data.
- **Tag tests:** If the contract says tags are free form, verify that a valid tag survives catalog discovery. A hard-coded vocabulary can turn a useful regression test into an accidental product rule.

These examples illustrate the reasoning, not permanent instructions about a particular endpoint. They don't authorize database writes, publishing, or deployment.
