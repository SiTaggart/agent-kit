---
name: git-clean-gone-branches
description: Clean up local branches whose remote tracking branch is gone. Use when the user says "clean up branches", "delete gone branches", "prune local branches", "clean gone", or wants to remove stale local branches that no longer exist on the remote. Also handles removing associated worktrees for branches that have them.
---

# Clean gone branches

Run `bash "$SKILL_DIR/scripts/clean-gone"` from the target repository.
Resolve SKILL_DIR from this installed skill. The script fetches and prunes
remote tracking refs, then reports local candidates and their risks. Pass a
verified base ref as the first argument when origin/HEAD is unavailable.

A missing upstream does not prove that local work is saved. Show the base,
branches, local-only commit counts and worktree state. Skip protected branches, unknown bases,
unique commits and occupied worktrees, including clean ones. Never remove a
worktree as part of branch cleanup. Offer separate inspection of retained work.

Accept a named subset of eligible branches. Get confirmation for the exact
list before deletion. Recheck each selected branch and its tip, then use only
Git's non-forced branch deletion option for still eligible entries. If the
host blocks deletion or Git refuses it, leave the branch intact and report
the reason. Verify and report deleted and retained names.
