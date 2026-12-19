---
name: agents-md
description: This skill should be used when the user asks to "create AGENTS.md", "update AGENTS.md", "maintain agent docs", "set up CLAUDE.md", or needs to keep agent instructions concise. Guides discovery of local skills and enforces minimal documentation style.
---

# Maintain project guidance

Read the existing project and personal guidance. Identify the canonical file,
links and host conventions. Preserve human decisions and unrelated edits.
Create a link only when requested or required by the project's setup. Keep
existing host-specific instructions intact.

Include facts that change the agent's decisions and are hard to infer from
source. Examples include an unusual test command, a protected directory,
or the reason a legacy dependency remains. Explain the reason when it limits
where the rule applies.

Point to an installed skill only for a workflow that needs explicit routing.
Leave discovery to the host. Keep procedures in the owning skill, and use
automated checks for mechanical requirements. Retain important safety
boundaries even when a tool enforces them.

For an audit, report proposed changes. For an edit, check the resulting
diff and verify any referenced paths, commands and links.
