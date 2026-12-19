---
name: obsidian-vault
description: Manage a local Obsidian vault from the command line using the Obsidian CLI. Use when the user wants to create, read, search, or organize notes, manage tasks, work with daily notes, handle properties/tags, or automate vault operations. Triggers on mentions of Obsidian, vault, notes, daily notes, or PKM workflows.
allowed-tools: Bash(obsidian *)
---

# Obsidian Vault Manager

Manage a local Obsidian vault using the `obsidian` CLI. Requires Obsidian 1.12+ running locally with CLI enabled.

## Loop Role

Obsidian is the durable note layer for interviews, transcripts, research
summaries, PRDs, kickoff docs, meeting notes, and agent session artifacts. Use
it to read or publish the human-facing record around the CE loops. Use QMD when
you need indexed search across that knowledge; use Obsidian when you need to
inspect, edit, open, or organize the vault itself.

## Prerequisites

- Obsidian app must be running (CLI connects to the running instance)
- CLI enabled: Settings > General > Command line interface
- `obsidian` binary on PATH (registered during CLI setup)

## Quick Start

```bash
# Check connectivity
obsidian version

# Read the active file
obsidian read

# Open today's daily note
obsidian daily

# Search the vault
obsidian search query="meeting notes"

# Create a new note
obsidian create name="Project Plan" content="# Project Plan\n\nTasks go here."
```

Use the [command reference](references/commands.md) for the requested operation. Check the target vault and path before writing. Confirm the result with a read.
