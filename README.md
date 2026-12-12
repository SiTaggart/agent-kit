# Agent Kit marketplace

Git-installable plugins for coding agents. Install the workflows you use and
switch command safeguards on or off separately.

## Plugins

<!-- counts:start -->
- design-guide: 1 skill
- engineering: 33 skills
- git: 11 skills
- hooks: 0 skills
- knowledge: 12 skills
- lox: 5 skills
- p3stack: 64 skills
<!-- counts:end -->

Run `bun run gen:counts` to rewrite the list from `plugins/*/skills/*/SKILL.md`.

- **[Engineering](plugins/engineering/README.md)** — skills for project
  control, planning, implementation, code review, debugging, and code taste.
  These workflows stay together because they share guidance and agent personas.
- **[Git](plugins/git/README.md)** — skills for commits, PRs, worktrees,
  history, and feedback.
- **[Knowledge](plugins/knowledge/README.md)** — skills for Markdown wiki
  maintenance, Obsidian, QMD, session research, and retained learnings.
- **[Hooks](plugins/hooks/README.md)** — independently switchable command
  safeguards. Contains no skills.
- **[P3Stack for T3 Code](plugins/p3stack/README.md)** — a pinned
  adaptation of Lauren Tan's PStack, with its upstream skills,
  companions, and guide. It delegates each role to a Claude, Codex, or Antigravity
  model through T3 orchestration. See its README for requirements and
  attribution.
- **[LOX](plugins/lox/README.md)** — explicitly invoked skills for PR
  descriptions, simplicity review, plans, adversarial review, and a local
  review/fix loop. Packaged separately for side-by-side trials.

Engineering, Git, Knowledge, Hooks, and Design Guide support Claude Code,
Codex, Cursor, Grok, and Antigravity. LOX supports Codex, Claude Code, and
Antigravity. P3Stack supports Codex, Claude Code, and Antigravity threads
inside T3 Code; Cursor users can use the native upstream PStack plugin. No
skill plugin includes hooks.

## Install

### Codex

```bash
codex plugin marketplace add SiTaggart/agent-kit
```

Install the plugins you want:

```bash
codex plugin add engineering@agent-kit
codex plugin add git@agent-kit
codex plugin add knowledge@agent-kit
codex plugin add hooks@agent-kit
codex plugin add p3stack@agent-kit
codex plugin add lox@agent-kit
codex plugin add design-guide@agent-kit
```

Start a new task after installing. Use `/plugins` to toggle an installed plugin.

For local development, register this checkout's
[Codex marketplace catalog](.agents/plugins/marketplace.json). Remote installs
use published repository content and do not include local edits.

### Claude Code

```text
/plugin marketplace add SiTaggart/agent-kit
/plugin install engineering@agent-kit
/plugin install git@agent-kit
/plugin install knowledge@agent-kit
/plugin install hooks@agent-kit
/plugin install p3stack@agent-kit
/plugin install lox@agent-kit
/plugin install design-guide@agent-kit
```

Install only the plugins you want. Choose project scope in the install prompt.
Use `/plugin disable <name>@agent-kit` to disable one plugin.

For shared project setup, add the marketplace under `extraKnownMarketplaces`
in the project's `.claude/settings.json` and enable the selected plugin IDs:

```json
{
  "extraKnownMarketplaces": {
    "agent-kit": {
      "source": { "source": "github", "repo": "SiTaggart/agent-kit" }
    }
  },
  "enabledPlugins": {
    "engineering@agent-kit": true,
    "git@agent-kit": true,
    "knowledge@agent-kit": true,
    "hooks@agent-kit": true
  }
}
```

### Cursor and Grok

Import `https://github.com/SiTaggart/agent-kit` through a Cursor private
marketplace, then enable the selected plugins on the project. Private
marketplaces require Teams. Grok Bot in Cursor uses the same manifests.
Prefer project scope; an account-wide install applies to every cloud agent.

### Antigravity

Every plugin ships a native `.antigravity-plugin/plugin.json` manifest
(`hooks` also ships root `hooks.json`, and `design-guide` ships
`mcp_config.json`).

To keep Antigravity automatically up to date without re-running
`agy plugin import`, symlink each plugin directory into
`~/.gemini/config/plugins/`. T3 Code's Antigravity provider symlinks to that
same directory, so both standalone `agy` and T3 Code pick up updates together.

If Claude Code auto-updates the `agent-kit` marketplace on your machine, point
the symlinks at Claude's marketplace clone (or swap `src` to your own stable
clone):

```bash
src="$HOME/.claude/plugins/marketplaces/agent-kit/plugins"
mkdir -p "$HOME/.gemini/config/plugins"
for plugin in engineering git knowledge hooks design-guide p3stack lox; do
  agy plugin uninstall "$plugin" 2>/dev/null || true
  ln -sfn "$src/$plugin" "$HOME/.gemini/config/plugins/$plugin"
done
agy plugin list
```

Start a new session after linking. Toggle any plugin on or off with
`agy plugin enable <name>` or `agy plugin disable <name>`.

## Personal guidance

Simon’s versioned personal guidance lives in [personal/AGENTS.md](personal/AGENTS.md).
See [personal/README.md](personal/README.md) for the one-time symlink setup and
the Git workflow for syncing it between machines. This is separate from plugin installation.

## Migrate from the combined plugin

The marketplace is still named `agent-kit`. The old `agent-kit@agent-kit`
plugin is replaced by `engineering`, `git`, `knowledge`, and `hooks`.

Refresh the marketplace, disable or uninstall the old combined plugin, and
install the new plugins you want. In Codex, refresh with
`codex plugin marketplace upgrade agent-kit`; use the plugin browser for the
old installation. In Claude, use `/plugin marketplace update agent-kit`, then
`/plugin uninstall agent-kit@agent-kit`.

Update any project `enabledPlugins` entries and qualified skill calls that
still use the old plugin ID. Skill names stay the same; their plugin namespaces
change. For example, Claude's `/agent-kit:ce-plan` becomes
`/engineering:ce-plan`.

To retain all previous capabilities, enable Engineering, Git, Knowledge, and
Hooks. Keeping the old plugin enabled can duplicate skills and safeguards.

## Repository layout

```text
.agents/plugins/marketplace.json  Codex catalog
.claude-plugin/marketplace.json   Claude catalog
.cursor-plugin/marketplace.json   Cursor/Grok catalog
.agents/skills/sync-p3stack/      Repo-only skill for syncing the p3stack port
plugins/
  engineering/                   Skills, manifests, README
  git/                           Skills, manifests, README
  knowledge/                     Skills, manifests, README
  hooks/                         Hooks, manifests, README
  p3stack/                       T3 Code port of PStack, with its guide
  lox/                           Selected Codex and Claude trial skills
  design-guide/                  Design guidance MCP server and skill
src/                             Marketplace validation CLI
tests/                           Plugin and script checks
personal/AGENTS.md               Versioned personal guidance
personal/README.md               Personal guidance setup and sync
AGENTS.md                        Repository-specific instructions
```

Each plugin owns its files. Marketplace sources resolve from the repository
root; component paths resolve from each plugin folder. Plugins can be cached
in different directories, so runtime references across plugins use installed
skill lookup rather than relative paths.

`AGENTS.md` is repository guidance and is not an installed plugin component.
Third-party adaptations keep their own license and pinned source attribution.

## Validate

Run from the repository root:

```bash
bun install --frozen-lockfile
bun install --cwd plugins/p3stack/skills/poteto-mode/scripts --frozen-lockfile
bun run validate
bun run test
bun run check
bun run type-check
bun run --cwd plugins/p3stack/skills/poteto-mode/scripts typecheck
```

Validation checks every marketplace plugin, its catalog entry and manifest,
skill and hook ownership, and retired paths. Tests exercise scripts,
packaging boundaries, and P3Stack's bundle contracts. These checks do not install
plugins into a harness.

## License

MIT. P3Stack and PStack retain their [upstream license](plugins/p3stack/LICENSE).
