import { parsePrNumber } from "./types.ts";
import type { CiClean, GitHubMergeAllowed, PrContext, ReadyPr, TerminalVerdict } from "./types.ts";

type ReadyVerdict = Extract<TerminalVerdict, { readonly kind: "READY" }>;

const context = {
  number: parsePrNumber(123),
  owner: "octocat",
  repo: "hello-world",
} satisfies PrContext;

const cleanCi = {
  all: [
    {
      description: "",
      kind: "passed",
      link: "",
      name: "ci",
      reportedState: "SUCCESS",
      workflow: "",
    },
  ],
  failed: [],
  github: {
    basis: "merge-state",
    headRollupState: "SUCCESS",
    kind: "allowed",
    mergeStateStatus: "CLEAN",
  },
  hadPreviousPassingCi: false,
  kind: "ci-clean",
  pending: [],
  source: "gh-pr-checks",
} satisfies CiClean;

const readyPr = {
  context,
  kind: "ready-pr",
  proof: {
    ci: cleanCi,
    gate: {
      draft: "not-draft",
      reviewDecision: "APPROVED",
      state: "OPEN",
    },
    mergeability: "clear",
    threads: [],
  },
} satisfies ReadyPr;

const ready = {
  exitCode: 0,
  kind: "READY",
  mode: "single",
  observedAt: "2026-07-26T00:00:00.000Z",
  schemaVersion: 1,
  scope: { kind: "single", pr: readyPr },
  sequence: 1,
  terminal: true,
} satisfies ReadyVerdict;

void ready;

// PR 179929's shape. Each assertion below stays a single short statement so a
// reformat cannot drift the directive away from the line that actually errors.
const refused = {
  basis: "rollup",
  headRollupState: "FAILURE",
  kind: "allowed",
  mergeStateStatus: "BLOCKED",
} as const;

// @ts-expect-error BLOCKED with a failing rollup is a refusal, not an allowance.
const refusalIsNotAllowed: GitHubMergeAllowed = refused;

// @ts-expect-error CI cannot be clean while GitHub refuses the merge.
const refusalIsNotClean: CiClean = { ...cleanCi, github: refused };

// @ts-expect-error READY cannot carry the failing-checks exit code.
const readyWithBlockerExit: ReadyVerdict = { ...ready, exitCode: 4 };

const unprovenPr = { context, kind: "ready-pr" } as const;

// @ts-expect-error An open READY row must carry positive readiness proof.
const readyWithoutProof: ReadyPr = unprovenPr;

void refusalIsNotAllowed;

void refusalIsNotClean;

void readyWithBlockerExit;

void readyWithoutProof;
