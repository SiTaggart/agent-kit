#!/bin/bash
#
# Blocks destructive agent commands.
# Prevents commits on main/master and forced recursive deletion.
#

input=$(cat)

if [ -z "$input" ]; then
  exit 0
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Blocked: python3 is required to parse hook input for branch protection." >&2
  exit 2
fi

if ! command=$(printf '%s' "$input" | python3 -c '
import json
import sys

data = json.loads(sys.stdin.read())
command = ""
if isinstance(data, dict):
    tool_input = data.get("tool_input")
    tool_call = data.get("toolCall")
    tool_args = tool_call.get("args") if isinstance(tool_call, dict) else None
    if isinstance(tool_input, dict) and isinstance(tool_input.get("command"), str):
        command = tool_input["command"]
    elif isinstance(tool_args, dict) and isinstance(tool_args.get("CommandLine"), str):
        command = tool_args["CommandLine"]
    elif isinstance(data.get("command"), str):
        command = data["command"]
# A literal search for a command is common during reviews. Keep checking
# compound commands and substitutions with the full policy below.
if command.lstrip().startswith(("rg ", "grep ")) and "--pre" not in command and not any(
    marker in command for marker in ("\n", ";", "|", "&", "$", "`", "<", ">")
):
    command = ""
sys.stdout.write(command)
'); then
  echo "Blocked: Could not parse hook input for branch protection." >&2
  exit 2
fi

if [ -z "$command" ]; then
  exit 0
fi

# Find a recursive flag in any argument of the same command segment.
# A short-flag cluster has one leading dash, so long options such as --worktree do not match.
recursive_flag='[[:space:]]([^;|&]*[[:space:]])?(-[^-[:space:];|&]*[rR][^[:space:];|&]*|--recursive)([[:space:];|&]|$)'

if echo "$command" | grep -qE "\\brm${recursive_flag}"'|\bfind\b[^;|&]*[[:space:]]-delete([[:space:];|&]|$)|\btruncate[[:space:]]'; then
  echo "Blocked: Destructive filesystem command is disabled for coding agents." >&2
  exit 2
fi

if echo "$command" | grep -qE '\bgit[[:space:]]+(reset[[:space:]]+--hard|clean[[:space:]]+-[^[:space:];|&]*f|checkout[[:space:]]+--|restore([[:space:]]|$)|stash[[:space:]]+(drop|clear)|push\b[^;|&]*--force([[:space:];|&]|$)|branch[[:space:]]+-[dD]|tag[[:space:]]+-d)'; then
  echo "Blocked: Destructive git command is disabled for coding agents." >&2
  exit 2
fi

if echo "$command" | grep -qE '\b(terraform|pulumi|cdk)[[:space:]]+destroy\b|\bdocker[[:space:]]+(system[[:space:]]+prune|volume[[:space:]]+(rm|prune)|compose\b[^;|&]*down\b[^;|&]*[[:space:]]-v([[:space:];|&]|$))|\bkubectl[[:space:]]+delete[[:space:]]+(namespace\b|[^;|&]*--all\b)'; then
  echo "Blocked: Destructive infrastructure command is disabled for coding agents." >&2
  exit 2
fi

if echo "$command" | grep -qE "\\b(chmod|chown)${recursive_flag}"'|(^|[;&|][[:space:]]*)(sudo[[:space:]]+)?(dd|mkfs(\.[^[:space:]]+)?|diskutil[[:space:]]+(eraseDisk|partitionDisk))\b'; then
  echo "Blocked: Destructive system command is disabled for coding agents." >&2
  exit 2
fi

if echo "$command" | grep -qE '\bgit[[:space:]].*\b(push|worktree)\b'; then
  if ! printf '%s' "$command" | python3 -c '
import re
import shlex
import sys

def block(reason):
    print("Blocked:", reason, file=sys.stderr)
    sys.exit(2)

# Only these global options consume the next word. Attached values and
# flags such as --no-pager occupy a single word.
takes_value = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env"}
for segment in re.split(r"[;|&\n]", sys.stdin.read()):
    for match in re.finditer(r"(?<![\w.])git\s+(?=-|push\b|worktree\b)", segment):
        try:
            words = iter(shlex.split(segment[match.end():]))
        except ValueError:
            block("Could not parse Git arguments.")
        for operation in words:
            if not operation.startswith("-"):
                break
            if operation in takes_value:
                next(words, None)
        else:
            continue

        args = list(words)
        if operation == "worktree" and args[:1] == ["remove"] and ("--force" in args or "-f" in args):
            block("Forced worktree removal can discard local changes.")
        if operation != "push" or "--dry-run" in args or "-n" in args:
            continue
        if "--force" in args:
            block("Destructive git command is disabled for coding agents.")
        for arg in args:
            target = arg.split(":")[-1].lstrip("+")
            if target in ("main", "master", "refs/heads/main", "refs/heads/master"):
                block("Cannot push directly to main or master.")
'; then
    exit 2
  fi
fi

if echo "$command" | grep -qE '\bgit\s+(commit|merge|rebase|cherry-pick|push([[:space:]]+(-u|--set-upstream|--force-with-lease|origin|HEAD))*[[:space:]]*([;|&]|$))'; then
  # Antigravity runs plugin hooks from the plugin root, passing the workspace path in stdin.
  hook_cwd=$(printf '%s' "$input" | python3 -c '
import json
import sys

data = json.loads(sys.stdin.read())
cwd = data.get("cwd") if isinstance(data, dict) else None
if isinstance(cwd, str):
    sys.stdout.write(cwd)
' 2>/dev/null || true)

  if [ -n "$hook_cwd" ] && [ -d "$hook_cwd" ]; then
    current_branch=$(git -C "$hook_cwd" branch --show-current 2>/dev/null)
  else
    current_branch=$(git branch --show-current 2>/dev/null)
  fi

  if [ "$current_branch" = "main" ] || [ "$current_branch" = "master" ]; then
    echo "Blocked: Cannot commit directly to '$current_branch' or push it directly. Use a feature branch." >&2
    exit 2
  fi
fi

exit 0
