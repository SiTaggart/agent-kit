---
name: onboarding
description: "Generate or refresh ONBOARDING.md for a codebase. Use for onboarding docs, new contributor docs, 'vonboard', or 'vonboarding'."
---

# Generate Onboarding Document

Crawl a repository and generate `ONBOARDING.md` at the repo root -- a document that helps new contributors understand the codebase without requiring the creator to explain it.

Read the existing guide before refreshing. Preserve human-only setup instructions and local exceptions. Flag conflicts with current evidence. Check the diff before delivery.

## Core Principles

1. **Write for humans first** -- Clear prose that a new developer can read and understand. Agent utility is a side effect of good human writing, not a separate goal.
2. **Show, don't just tell** -- Use ASCII diagrams for architecture and flow, markdown tables for structured information, and backtick formatting for all file paths, commands, and code references.
Explain how a contributor can run, understand and change the project.
Use diagrams where they clarify a real flow. Link to maintained instructions.
Check facts against source and label uncertainty. Include configuration names
from examples without reading or reproducing secrets.

### Phase 1: Gather Inventory

Run the bundled inventory script (`scripts/inventory.mjs`) to get a structural map of the repository without reading every file:

```bash
node scripts/inventory.mjs --root .
```

Parse the JSON output. This provides:
- Project name, languages, frameworks, package manager, test framework
- Directory structure (top-level + one level into source directories)
- Entry points per detected ecosystem
- Available scripts/commands
- Existing documentation files (with first-heading titles for triage)
- Test infrastructure
- Infrastructure and external dependencies (env files, docker services, detected integrations)
- Monorepo structure (if applicable)

If the script fails or returns an error field, report the issue to the user and stop. Do not attempt to write `ONBOARDING.md` from incomplete data.

### Phase 2: Read Key Files

Guided by the inventory, read files that are essential for understanding the codebase. Use the native file-read tool (not shell commands).

**What to read and why:**

Read files in parallel batches where there are no dependencies between them. For example, batch README.md, entry points, and AGENTS.md/CLAUDE.md together in a single turn since none depend on each other's content.

Only read files whose content is needed to write the six sections with concrete, specific detail. The inventory already provides structure, languages, frameworks, scripts, and entry point paths -- don't re-read files just to confirm what the inventory already says. Different repos need different amounts of reading; a small CLI tool might need 4 files, a complex monorepo might need 20. Let the sections drive what you read, not an arbitrary count.

**Priority order:**

1. **README.md** (if exists) -- for project purpose and setup instructions
2. **Primary entry points** -- the files listed in `entryPoints` from the inventory. These reveal what the application does when it starts.
3. **Route/controller files** -- look for `routes/`, `app/controllers/`, `src/routes/`, `src/api/`, or similar directories from the inventory structure. Read the main route file to understand the primary flow.
4. **Configuration files that reveal architecture and external dependencies** -- `docker-compose.yml`, `.env.example`, `.env.sample`, database config, `next.config.*`, `vite.config.*`, or similar. Only read these if they exist in the inventory. **Never read `.env` itself** -- only `.env.example` or `.env.sample` templates. Extract variable names only, never values.
5. **AGENTS.md or CLAUDE.md** (if exists) -- for project conventions and patterns already documented.
6. **Discovered documentation** -- the inventory's `docs` list includes each file's title (first heading). Use those titles to decide which docs are relevant to the five sections without reading them first. Only read the full content of docs whose titles indicate direct relevance. Skip dated brainstorm/plan files unless the focus hint specifically calls for them.

Do not read files speculatively. Every file read should be justified by the inventory output and traceable to a section that needs it.

### Phase 3: Write ONBOARDING.md

Explain the project, primary flows and local setup from verified evidence. Use [section examples](references/guide-examples.md) where useful. Omit irrelevant sections.
### Phase 4: Quality Check

Before writing the file, verify:
### Phase 4: Verify and deliver

Check paths, commands, setup exceptions and key flows against the repository.
Review the diff for lost local knowledge. Report the guide path, material
changes and any setup steps you could not verify.
