# Post-Ideation Workflow

Use this after merging and deduplicating candidates.

## Phase 3: Adversarial Filtering

Critique every candidate directly in the orchestrator — no critique sub-agents, and no replacement ideas unless explicitly refining. Every rejection gets a one-line reason.

Rejection criteria: too vague; not actionable; duplicates a stronger idea; not grounded in the stated context; too expensive relative to likely value; already covered by existing workflows or docs; better handled as a brainstorm variant; **unjustified** (no articulated basis, or the stated basis does not actually support the claimed move); **below ambition floor** (fails the meeting-test — waived under tactical scope); **subject-replacement** (abandons the subject rather than operating on it); **scope overrun** (expands beyond the asked slice without a basis that justifies it).

Score survivors weighing: groundedness, **basis strength** (`direct:` > `external:` > `reasoned:`; none excluded), expected value, novelty, pragmatism, leverage on future work, implementation burden, overlap with stronger ideas, and **axis spread** when axes exist — spread is a list-level concern applied after per-idea filtering: prefer borderline candidates on under-represented axes, and record any axis with zero survivors as a deliberate gap in the rejection summary.

Keep 5-7 survivors by default. Too many → a second, stricter pass. Fewer than 5 → report that honestly rather than lowering the bar.

## Phase 4: Present the Survivors

First write `<scratch-dir>/survivors.md` (survivor list + focus hint, grounding summary, rejection summary) — best-effort checkpoint; warn and proceed on failure.

Present each survivor: title, description, axis (when axes exist), basis (tagged, with the quoted evidence, cited source, or written-out argument), rationale, downsides, confidence score, estimated complexity. Follow with a brief rejection summary so the user sees what was considered and cut. Keep it concise; allow lightweight follow-up.

## Phase 5: Persistence (Opt-In)

Save a durable record only on request. Honor explicit path overrides.

Save to `.ai/ideation/YYYY-MM-DD-<topic>-ideation.md` (`-open-ideation` when no focus), creating the directory if needed. When resuming, update the existing file in place and preserve explored markers. Structure:

```markdown
---
date: YYYY-MM-DD
topic: <kebab-case-topic>
focus: <optional focus hint>
mode: <repo-grounded | elsewhere-software | elsewhere-non-software>
---

# Ideation: <Title>

## Grounding Context
[Grounding summary from Phase 1]

## Topic Axes
[Axis list, or the skip line recorded in Phase 1.5. Omit when not applicable.]

## Ranked Ideas

### 1. <Idea Title>
**Description:** / **Axis:** / **Basis:** / **Rationale:** / **Downsides:** / **Confidence:** / **Complexity:** / **Status:** [Unexplored / Explored]

## Rejection Summary

| # | Idea | Reason Rejected |
|---|------|-----------------|
[Include unrecovered axis gaps as rows: `axis: <name> — recovery skipped (cap reached)`]
```

## Phase 6: Refine or Hand Off

Deliver the ranked ideas. Save via Phase 5 only on request. When asked to explore a selected idea, pass its constraints to `ce-brainstorm`.

## Quality Bar

Before finishing, confirm: the set is grounded in the stated context; every survivor carries a basis that actually supports its move and passes the meeting-test (unless waived); no survivor replaces the subject; axis spread was applied and zero-survivor axes are recorded as deliberate gaps; the full candidate list existed before filtering and every rejection has a reason; survivors are materially better than a naive "give me ideas" list; persistence followed user choice; and acting on an idea routes to `ce-brainstorm`, not directly to implementation.
