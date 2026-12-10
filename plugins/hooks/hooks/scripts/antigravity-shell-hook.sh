#!/bin/bash
#
# Antigravity PreToolUse adapter for prevent-main-commit.sh.
# Always exits 0 and prints Antigravity PreToolUse JSON on stdout.
#

policy="$(cd "$(dirname "$0")" && pwd)/prevent-main-commit.sh"
input=$(cat)
stderr_file=$(mktemp)
trap 'rm -f "$stderr_file"' EXIT

set +e
printf '%s' "$input" | /bin/bash "$policy" >/dev/null 2>"$stderr_file"
status=$?
set -e

if ! command -v python3 >/dev/null 2>&1; then
  printf '%s\n' '{"decision":"deny","reason":"Blocked: python3 is required to format Antigravity hook output."}'
  exit 0
fi

ANTIGRAVITY_HOOK_STATUS="$status" python3 -c '
import json
import os
import sys

status = int(os.environ["ANTIGRAVITY_HOOK_STATUS"])
message = sys.stdin.read().strip() or "Blocked by agent-kit hook"
if status == 0:
    print(json.dumps({"decision": "allow"}))
else:
    print(json.dumps({
        "decision": "deny",
        "reason": message,
    }))
' <"$stderr_file"
