---
name: ce-slack-research
description: "Use only when the user explicitly asks to search Slack or wants Slack discussions, decisions, or organizational context about a named topic."
---

# /ce-slack-research

Search Slack for organizational context and receive an interpreted research digest.

## Usage

```
/ce-slack-research [topic or question]
/ce-slack-research
```

The input can be a keyword, a natural language question, or include Slack search modifiers like channel hints (`in:#channel`) and date filters (`after:YYYY-MM-DD`). The agent extracts the topic and formulates searches from whatever form the input takes.

## Execution

Ask for the topic only when it is missing. Use the installed Slack tools
within the requested scope. Read [research guidance](references/slack-researcher.md)
and return the digest. For large searches, a fresh read-only researcher can
keep bulky results out of the main thread. Pass the topic and absolute
reference path. If access fails, report the gap.
