# Hooks

Independently switchable shell command safeguards for Claude Code, Codex,
Cursor, Grok, and Antigravity. Part of the [Agent Kit marketplace](../../README.md).

This plugin contains no skills. Enable or disable it independently of
Engineering, Git, and Knowledge.

## Install

Add the [marketplace](../../README.md#install), then install Hooks explicitly.

Codex:

```bash
codex plugin add hooks@agent-kit
```

Claude Code:

```text
/plugin install hooks@agent-kit
```

In Cursor, enable `hooks` from the private marketplace on the project.
Grok Bot in Cursor uses the same plugin. Prefer project scope.

In Antigravity, symlink `plugins/hooks` into `~/.gemini/config/plugins/hooks`
as shown in the [Antigravity install guide](../../README.md#antigravity).

## Safeguards

The shared policy script blocks direct commits and common push forms targeting
`main` and `master`, forced worktree removal and other destructive commands.
It rejects malformed nonempty input. Remote branch rules remain necessary. These are command checks, not a sandbox or a complete shell parser.

- Claude automatically loads `hooks/hooks.json` for `PreToolUse` on `Bash|Shell`.
- Codex's manifest names that same hook configuration.
- Cursor loads `hooks/cursor.json` for `beforeShellExecution`. Its wrapper
  converts the shared policy's exit code to Cursor permission JSON.
- Antigravity loads root `hooks.json` for `PreToolUse` on `run_command`. Its
  wrapper always exits `0` and prints Antigravity decision JSON (`allow` or
  `deny` with `reason`).

The scripts require Bash and Python 3. The policy can parse input without jq.

## Disable

In Codex CLI, open `/plugins` and toggle Hooks. In Claude Code, run:

```text
/plugin disable hooks@agent-kit
```

In Cursor, disable `hooks` in the project's plugin settings. In Antigravity,
run `agy plugin disable hooks`. The skill plugins remain enabled.

## Maintain and validate

- [Shared policy](hooks/scripts/prevent-main-commit.sh)
- [Cursor wrapper](hooks/scripts/cursor-shell-hook.sh)
- [Antigravity wrapper](hooks/scripts/antigravity-shell-hook.sh)
- [Claude and Codex configuration](hooks/hooks.json)
- [Cursor configuration](hooks/cursor.json)
- [Antigravity configuration](hooks.json)

Run the [repository checks](../../README.md#validate) from the repository root.
Tests exercise representative allowed and blocked commands and packaged paths.

## License

MIT.
