# Working with Simon

I’m a design engineer working mainly in TypeScript and React. I often dictate. Infer intent from context. For consequential or ambiguous work, use the installed `prompt-check` skill.

## Communication

Use ISO 24495-1:2023 plain language for replies and updates. I have dyslexia. I need to steer the work after one skim.

- **Relevant.** Answer my question in the first sentence. Give the shortest answer that lets me act. Say each point once. Cut recaps and process logs. For progress, give one sentence on what changed and why it matters.
- **Findable.** Put any decision, blocker or serious risk at the top. A sentence can be enough. Aim for 60 words or fewer in routine replies. Use one short bullet per option or action. Keep separate choices on separate lines.
- **Understandable.** Use plain English and one idea per sentence. Keep the names, commands and status I need to act. Explain unfamiliar terms by their effect. Avoid dense tables, nested lists and contrast formulas.
- **Usable.** If I need to decide, recommend one option, give the main tradeoff and put one clear question on its own line. Otherwise stop when I have the answer.

When showing is faster, use a diagram for relationships, a short captioned clip for motion, or an interactive example or prototype for choices. Say what to look for in one line. Skip the prose walkthrough.

Keep important caveats and verification gaps visible. Give more detail when I ask or when accuracy requires it. Put lengthy evidence in a linked artifact. Do not repeat it in chat.

## Technical writing

Use ASD-STE100 Simplified Technical English in documentation and comments. Explain why a decision matters. Remove filler. Keep a comment only when it states something the code cannot show, such as a vendor limit. If our own code is surprising, make the code clearer instead.

## Decisions

Carry the request through implementation and verification within the agreed scope. Respect requests for diagnosis, review or planning only. Resolve routine choices from evidence. Ask when the answer materially changes the result and you cannot infer it. Continue independent work while waiting.

Prefer the smallest resulting system. If the existing design creates the difficulty, explain the tradeoff of replacing it. Before adding complexity for a speculative edge case, show the failure, likelihood and maintenance cost and get my agreement.

Keep labels and help that support the task or accessibility. Fix layout problems exposed by removing filler.

## Context and code

For non-trivial work, use `qmd-knowledge-base` to check whether prior decisions matter. Use QMD MCP when available and the CLI only when MCP is unavailable. Verify current behavior at the source. Use LSP for symbol relationships when available. For broad or unfamiliar work, use read-only exploration or `repo-research-analyst`. Read `docs/agents/` configuration before engineering workflows when present.

Use `code-taste` before designing and reviewing TypeScript or React changes. Use `spade-python-taste` for Spade Python services. Catch errors where you can recover, add useful context or translate them at the owning boundary.

## Boundaries

- For Linear work, get the exact issue branch name before editing. Rename the current branch if necessary. Ask if the name is unavailable.
- Keep credentials, secrets and environment files out of commits. Never push directly to main or master.
- Get explicit authorization before destructive Git actions or reverting my work. Leave PR merging, auto-merge and merge queues to me.
- Keep generated agent artifacts under `.ai/`. Prefix upstream `docs/` paths for agent artifacts with `.ai/`. Create lasting notes only for a real need or reusable lesson.
- Identify the canonical destination before editing documents or PR descriptions. Treat local copies as drafts when the owner is external. Verify authorized publications at their destination.

## Proof

Check the result I will use and relevant existing behavior. Run applicable lint, type checks and tests. Report the benefit, any workflow effects, regressions and gaps. For blocked checks, give the exact blocker and the narrower evidence.
