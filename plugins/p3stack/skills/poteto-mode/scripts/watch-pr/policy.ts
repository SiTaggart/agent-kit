import { WatcherQueryError, resolveChecks, resolveReviewThreads } from "./github.ts";
import type {
  BlockerVerdict,
  CiState,
  FailedCheck,
  GitHubMergeAssessment,
  GitHubReader,
  MergeBlocker,
  MergeGateReason,
  MergeStateStatus,
  MergedPr,
  NonEmpty,
  PendingCheck,
  PollingOptions,
  PrContext,
  PrDecision,
  PrNumber,
  PrSnapshot,
  ProgressVerdict,
  PullRequestFacts,
  QueryFailure,
  QueueTerminalVerdict,
  ReadyPr,
  RollupState,
  StackDecision,
  TerminalVerdict,
  TimeoutVerdict,
  WatchMode,
  WatcherVerdict,
} from "./types.ts";
import { nonEmpty } from "./types.ts";

export function assessGitHubMerge(args: {
  readonly headRollupState: RollupState;
  readonly mergeStateStatus: MergeStateStatus;
}): GitHubMergeAssessment {
  if (args.mergeStateStatus === "BLOCKED") {
    if (args.headRollupState === "ERROR" || args.headRollupState === "FAILURE") {
      return {
        headRollupState: args.headRollupState,
        kind: "refused",
        mergeStateStatus: args.mergeStateStatus,
      };
    }

    return {
      basis: "rollup",
      headRollupState: args.headRollupState,
      kind: "allowed",
      mergeStateStatus: args.mergeStateStatus,
    };
  }

  return {
    basis: "merge-state",
    headRollupState: args.headRollupState,
    kind: "allowed",
    mergeStateStatus: args.mergeStateStatus,
  };
}

async function mergeAssessment(reader: GitHubReader, facts: PullRequestFacts) {
  const commits = await reader.commitRollups(facts.context);

  const headRollupState =
    facts.headRefOid === null
      ? null
      : (commits.find((commit) => commit.oid === facts.headRefOid)?.state ?? null);

  return {
    github: assessGitHubMerge({
      headRollupState,
      mergeStateStatus: facts.mergeStateStatus,
    }),
    hadPreviousPassingCi: commits.some(
      (commit) => commit.oid !== facts.headRefOid && commit.state === "SUCCESS",
    ),
  };
}

const AUTOMATION_TOKENS = [
  "bugbot",
  "security review",
  "pr review automation",
  "review automation",
] as const;

export async function readSnapshot(args: {
  readonly allowDraft: boolean;
  readonly context: PrContext;
  readonly pendingHistory: "include" | "omit";
  readonly reader: GitHubReader;
}): Promise<PrSnapshot> {
  const facts = await args.reader.pullRequest(args.context);

  if (facts.state === "MERGED" || facts.mergedAt !== null) {
    return { context: args.context, facts, kind: "merged" };
  }

  if (facts.state === "CLOSED") {
    return { context: args.context, facts, kind: "closed" };
  }

  const threads = await resolveReviewThreads(args.reader, args.context);
  const checks = await resolveChecks(args.reader, args.context);

  const failed = nonEmpty(
    checks.checks.filter((check): check is FailedCheck => check.kind === "failed"),
  );

  const pending = nonEmpty(
    checks.checks.filter((check): check is PendingCheck => check.kind === "pending"),
  );

  let ci: CiState;

  if (failed === null && pending !== null && args.pendingHistory === "omit") {
    ci = {
      all: checks.checks,
      failed: [],
      hadPreviousPassingCi: false,
      kind: "ci-pending",
      pending,
      source: checks.source,
    };
  } else {
    const merge = await mergeAssessment(args.reader, facts);

    const base = {
      all: checks.checks,
      hadPreviousPassingCi: merge.hadPreviousPassingCi,
      source: checks.source,
    };

    if (failed !== null) {
      ci = {
        ...base,
        failed,
        github: merge.github,
        kind: "ci-failing",
        pending: pending ?? [],
      };
    } else if (merge.github.kind === "refused") {
      ci = {
        ...base,
        failed: [],
        github: merge.github,
        kind: "ci-github-rejected",
        pending: pending ?? [],
      };
    } else if (pending !== null) {
      ci = { ...base, failed: [], kind: "ci-pending", pending };
    } else {
      ci = {
        ...base,
        failed: [],
        github: merge.github,
        kind: "ci-clean",
        pending: [],
      };
    }
  }

  return {
    ci,
    context: args.context,
    facts,
    kind: "open",
    reviewAutomationRunning: checks.checks.some(
      (check) =>
        check.kind === "pending" &&
        AUTOMATION_TOKENS.some((token) => check.name.toLowerCase().includes(token)),
    ),
    threads,
  };
}

const conflictBlocker = (row: PrSnapshot): MergeBlocker | null =>
  row.kind === "open" &&
  (row.facts.mergeable === "CONFLICTING" ||
    row.facts.mergeStateStatus === "DIRTY" ||
    row.facts.mergeStateStatus === "CONFLICTING")
    ? { facts: row.facts, kind: "merge-conflicts", pr: row.context }
    : null;

function threadBlocker(row: PrSnapshot): MergeBlocker | null {
  if (row.kind !== "open") {
    return null;
  }

  const threads = nonEmpty(row.threads);

  return threads === null ? null : { kind: "review-threads", pr: row.context, threads };
}

const ciBlocker = (row: PrSnapshot): MergeBlocker | null =>
  row.kind === "open" && (row.ci.kind === "ci-failing" || row.ci.kind === "ci-github-rejected")
    ? { ci: row.ci, kind: "failing-checks", pr: row.context }
    : null;

function gateReason(row: PrSnapshot, allowDraft: boolean): MergeGateReason | null {
  if (row.kind === "merged") {
    return null;
  }

  if (row.kind === "closed") {
    return "closed-without-merge";
  }

  if (row.facts.isDraft && !allowDraft) {
    return "draft-pr";
  }

  return row.facts.reviewDecision === "CHANGES_REQUESTED" ? "changes-requested" : null;
}

function gateBlocker(row: PrSnapshot, allowDraft: boolean): MergeBlocker | null {
  const reason = gateReason(row, allowDraft);

  return reason === null ||
    (reason === "draft-pr" && row.kind === "open" && row.ci.kind === "ci-pending")
    ? null
    : { kind: "merge-gate", pr: row.context, reason };
}

function readyContribution(row: PrSnapshot, allowDraft: boolean): ReadyPr | MergedPr | null {
  if (row.kind === "merged") {
    return {
      context: row.context,
      kind: "merged-pr",
      mergedAt: row.facts.mergedAt,
    };
  }

  if (
    row.kind !== "open" ||
    row.ci.kind !== "ci-clean" ||
    row.threads.length !== 0 ||
    conflictBlocker(row) !== null ||
    gateReason(row, allowDraft) !== null
  ) {
    return null;
  }

  const reviewDecision = row.facts.reviewDecision;

  if (reviewDecision === "CHANGES_REQUESTED") {
    return null;
  }

  return {
    context: row.context,
    kind: "ready-pr",
    proof: {
      ci: row.ci,
      gate: {
        draft: row.facts.isDraft ? "draft-allowed" : "not-draft",
        reviewDecision,
        state: "OPEN",
      },
      mergeability: "clear",
      threads: [],
    },
  };
}

export function classifyPr(row: PrSnapshot, allowDraft = false): PrDecision {
  for (const blocker of [
    conflictBlocker(row),
    threadBlocker(row),
    ciBlocker(row),
    gateBlocker(row, allowDraft),
  ]) {
    if (blocker !== null) {
      return { blocker, kind: "blocker" };
    }
  }

  if (row.kind === "open" && row.ci.kind === "ci-pending") {
    return { frontier: row.context, kind: "waiting", pending: row.ci.pending };
  }

  const ready = readyContribution(row, allowDraft);

  if (ready === null) {
    throw new Error("snapshot has no classified decision");
  }

  return ready.kind === "merged-pr" ? { kind: "merged", pr: ready } : { kind: "ready", pr: ready };
}

export function selectTierMajorStackDecision(
  rows: NonEmpty<PrSnapshot>,
  allowDraft = false,
): StackDecision {
  for (const tier of [conflictBlocker, threadBlocker, ciBlocker]) {
    for (const row of rows) {
      const blocker = tier(row);

      if (blocker !== null) {
        return { blocker, kind: "blocker" };
      }
    }
  }

  for (const row of rows) {
    const blocker = gateBlocker(row, allowDraft);

    if (blocker !== null) {
      return { blocker, kind: "blocker" };
    }
  }

  for (const row of rows) {
    if (row.kind === "open" && row.ci.kind === "ci-pending") {
      return {
        frontier: row.context,
        kind: "waiting",
        pending: row.ci.pending,
      };
    }
  }

  const prs = nonEmpty(
    rows
      .map((row) => readyContribution(row, allowDraft))
      .filter((row): row is ReadyPr | MergedPr => row !== null),
  );

  if (prs === null || prs.length !== rows.length) {
    throw new Error("stack has no classified decision");
  }

  return { kind: "clear", prs };
}

export const queryBackoffSeconds = (interval: number, failures: number): number =>
  Math.min(Math.max(interval, 60) * 2 ** (failures - 1), 300);

interface Envelope<M extends WatchMode> {
  readonly mode: M;
  readonly observedAt: string;
  readonly schemaVersion: 1;
  readonly sequence: number;
}

type Payload<V> = V extends unknown ? Omit<V, keyof Envelope<WatchMode>> : never;

type VerdictPayload = Payload<WatcherVerdict>;

export interface VerdictStamp<M extends WatchMode = WatchMode> {
  <const P extends VerdictPayload>(payload: P): Envelope<M> & P;
  <const P extends VerdictPayload, M2 extends WatchMode>(payload: P, mode: M2): Envelope<M2> & P;
}

export function verdictFactory<M extends WatchMode>(clock: WatchClock, mode: M): VerdictStamp<M> {
  let sequence = 0;
  function stamp<const P extends VerdictPayload>(payload: P): Envelope<M> & P;
  function stamp<const P extends VerdictPayload, M2 extends WatchMode>(
    payload: P,
    mode: M2,
  ): Envelope<M2> & P;
  function stamp<const P extends VerdictPayload>(
    payload: P,
    override?: WatchMode,
  ): Envelope<WatchMode> & P {
    return {
      mode: override ?? mode,
      observedAt: clock.observedAt(),
      schemaVersion: 1,
      sequence: (sequence += 1),
      ...payload,
    };
  }

  return stamp;
}

function blockerVerdict(stamp: VerdictStamp, blocker: MergeBlocker): BlockerVerdict {
  switch (blocker.kind) {
    case "merge-conflicts":
      return stamp({ blocker, exitCode: 2, kind: "BLOCKER", terminal: true });
    case "review-threads":
      return stamp({ blocker, exitCode: 3, kind: "BLOCKER", terminal: true });
    case "failing-checks":
      return stamp({ blocker, exitCode: 4, kind: "BLOCKER", terminal: true });
    case "merge-gate":
      return stamp({ blocker, exitCode: 6, kind: "BLOCKER", terminal: true });
    default: {
      const exhaustive: never = blocker;

      return exhaustive;
    }
  }
}

export function statusQueryVerdict(
  stamp: VerdictStamp,
  failures: number,
  failure: QueryFailure,
): BlockerVerdict {
  return stamp({
    blocker: { failure, failures, kind: "status-query" },
    exitCode: 7,
    kind: "BLOCKER",
    terminal: true,
  });
}

export interface WatchClock {
  now(): number;
  observedAt(): string;
  sleep(seconds: number): Promise<void>;
}

export interface RunDependencies {
  readonly clock: WatchClock;
  readonly emit: (verdict: ProgressVerdict) => void;
  readonly reader: GitHubReader;
}

const deadlinePassed = (started: number, options: PollingOptions, now: number): boolean =>
  options.timeout > 0 && now - started >= options.timeout;

type StepResult<V> =
  | { readonly kind: "terminal"; readonly verdict: V }
  | {
      readonly kind: "sleep";
      readonly onDeadline?: () => V;
      readonly seconds: number;
    }
  | { readonly kind: "continue" };

async function pollUntilTerminal<V>(args: {
  readonly dependencies: RunDependencies;
  readonly options: PollingOptions;
  readonly stamp: VerdictStamp;
  readonly step: () => Promise<StepResult<V>>;
}): Promise<V | BlockerVerdict | TimeoutVerdict> {
  let failures = 0;
  const started = args.dependencies.clock.now();

  const sleep = async (seconds: number): Promise<void> => {
    const remaining =
      args.options.timeout > 0
        ? Math.max(0, args.options.timeout - (args.dependencies.clock.now() - started))
        : seconds;

    await args.dependencies.clock.sleep(Math.min(seconds, remaining));
  };

  for (;;) {
    let result: StepResult<V>;

    try {
      result = await args.step();
      failures = 0;
    } catch (error) {
      if (!(error instanceof WatcherQueryError)) {
        throw error;
      }

      failures += 1;

      if (!error.failure.retryable || failures >= args.options.maxQueryErrors) {
        return statusQueryVerdict(args.stamp, failures, error.failure);
      }

      const retryInSeconds = queryBackoffSeconds(args.options.interval, failures);

      args.dependencies.emit(
        args.stamp({
          consecutiveFailures: failures,
          failure: error.failure,
          kind: "RETRY",
          retryInSeconds,
          terminal: false,
        }),
      );

      if (deadlinePassed(started, args.options, args.dependencies.clock.now())) {
        return args.stamp({
          exitCode: 5,
          kind: "TIMEOUT",
          reason: { failure: error.failure, kind: "status-unavailable" },
          terminal: true,
        });
      }

      await sleep(retryInSeconds);
      continue;
    }

    if (result.kind === "terminal") {
      return result.verdict;
    }

    if (result.kind === "sleep") {
      if (
        result.onDeadline !== undefined &&
        deadlinePassed(started, args.options, args.dependencies.clock.now())
      ) {
        return result.onDeadline();
      }

      await sleep(result.seconds);
    }
  }
}

export async function runSimple(args: {
  readonly contexts: NonEmpty<PrContext>;
  readonly dependencies: RunDependencies;
  readonly mode: WatchMode;
  readonly options: PollingOptions;
  readonly statusOnly: boolean;
}): Promise<TerminalVerdict> {
  const stamp = verdictFactory(args.dependencies.clock, args.mode);

  const step = async (): Promise<StepResult<TerminalVerdict>> => {
    const rows: Array<PrSnapshot> = [];

    for (const context of args.contexts) {
      rows.push(
        await readSnapshot({
          allowDraft: args.options.allowDraft,
          context,
          pendingHistory: "include",
          reader: args.dependencies.reader,
        }),
      );
    }

    const complete = nonEmpty(rows);

    if (complete === null) {
      throw new Error("watch context cannot be empty");
    }

    if (args.statusOnly) {
      return {
        kind: "terminal",
        verdict: stamp({
          exitCode: 0,
          kind: "STATUS",
          reason: "status-only",
          rows: complete,
          terminal: true,
        }),
      };
    }

    if (args.mode === "queued-stack") {
      throw new Error("queued-stack requires status-only in the simple runner");
    }

    if (args.mode === "stack") {
      args.dependencies.emit(
        stamp({ kind: "STATUS", reason: "poll", rows: complete, terminal: false }, args.mode),
      );
    }

    const decision =
      args.mode === "single"
        ? classifyPr(complete[0], args.options.allowDraft)
        : selectTierMajorStackDecision(complete, args.options.allowDraft);

    if (decision.kind === "blocker") {
      return {
        kind: "terminal",
        verdict: blockerVerdict(stamp, decision.blocker),
      };
    }

    if (decision.kind === "ready" || decision.kind === "merged") {
      return {
        kind: "terminal",
        verdict: stamp(
          {
            exitCode: 0,
            kind: "READY",
            scope: { kind: "single", pr: decision.pr },
            terminal: true,
          },
          args.mode,
        ),
      };
    }

    if (decision.kind === "clear") {
      return {
        kind: "terminal",
        verdict: stamp(
          {
            exitCode: 0,
            kind: "READY",
            scope: { kind: "stack", prs: decision.prs },
            terminal: true,
          },
          args.mode,
        ),
      };
    }

    args.dependencies.emit(
      stamp({
        frontier: decision.frontier,
        kind: "WAITING",
        reason: { kind: "pending-checks", pending: decision.pending },
        terminal: false,
      }),
    );

    return {
      kind: "sleep",
      onDeadline: () =>
        stamp({
          exitCode: 5,
          kind: "TIMEOUT",
          reason: { kind: "pending-checks", pending: decision.pending },
          terminal: true,
        }),
      seconds: args.options.interval,
    };
  };

  return pollUntilTerminal({
    dependencies: args.dependencies,
    options: args.options,
    stamp,
    step,
  });
}

export type QueueWork =
  | {
      readonly kind: "whole-stack-sweep";
      readonly remaining: NonEmpty<PrContext>;
    }
  | { readonly frontier: PrContext; readonly kind: "frontier-poll" };

export interface QueueState {
  readonly frontier: PrContext | null;
  readonly lastWaitKey: string | null;
  readonly nextSweepAt: number;
  readonly queue: NonEmpty<PrContext>;
  readonly snapshots: ReadonlyMap<PrNumber, PrSnapshot>;
  readonly startedAt: number;
  readonly work: QueueWork | null;
}

export const createQueueState = (queue: NonEmpty<PrContext>, now: number): QueueState => ({
  frontier: null,
  lastWaitKey: null,
  nextSweepAt: now,
  queue,
  snapshots: new Map(),
  startedAt: now,
  work: { kind: "whole-stack-sweep", remaining: queue },
});

const orderedRows = (state: QueueState): Array<PrSnapshot> =>
  state.queue.flatMap((context) => {
    const row = state.snapshots.get(context.number);

    return row === undefined ? [] : [row];
  });

const activeRows = (state: QueueState): Array<PrSnapshot> =>
  orderedRows(state).filter((row) => row.kind !== "merged");

export function planQueue(state: QueueState, now: number): QueueState {
  if (state.work !== null) {
    return state;
  }

  if (state.snapshots.size === 0 || now >= state.nextSweepAt) {
    const remaining = nonEmpty(
      state.queue.filter((context) => state.snapshots.get(context.number)?.kind !== "merged"),
    );

    if (remaining !== null) {
      return { ...state, work: { kind: "whole-stack-sweep", remaining } };
    }
  }

  const frontier = activeRows(state).at(0)?.context;

  return frontier === undefined ? state : { ...state, work: { frontier, kind: "frontier-poll" } };
}

export interface QueueSnapshotResult {
  readonly completedSweepRows: NonEmpty<PrSnapshot> | null;
  readonly state: QueueState;
}

export function applyQueueSnapshot(
  state: QueueState,
  snapshot: PrSnapshot,
  now: number,
  options: PollingOptions,
): QueueSnapshotResult {
  if (state.work === null) {
    throw new Error("queue has no read in flight");
  }

  const snapshots = new Map(state.snapshots);
  snapshots.set(snapshot.context.number, snapshot);
  const base = { ...state, snapshots };

  if (state.work.kind === "frontier-poll") {
    return { completedSweepRows: null, state: { ...base, work: null } };
  }

  const [head, ...tail] = state.work.remaining;

  if (head.number !== snapshot.context.number) {
    throw new Error("snapshot does not match sweep head");
  }

  const remaining = nonEmpty(tail);

  if (remaining !== null) {
    return {
      completedSweepRows: null,
      state: { ...base, work: { kind: "whole-stack-sweep", remaining } },
    };
  }

  const rows = nonEmpty(
    state.queue.flatMap((context) => {
      const row = snapshots.get(context.number);

      return row === undefined ? [] : [row];
    }),
  );

  if (rows === null || rows.length !== state.queue.length) {
    throw new Error("sweep completed without every snapshot");
  }

  return {
    completedSweepRows: rows,
    state: { ...base, nextSweepAt: now + options.sweepInterval, work: null },
  };
}

export type QueueEvaluation =
  | {
      readonly kind: "complete";
      readonly merged: NonEmpty<MergedPr>;
      readonly state: QueueState;
    }
  | {
      readonly blocker: MergeBlocker;
      readonly kind: "blocker";
      readonly state: QueueState;
    }
  | {
      readonly frontier: PrContext;
      readonly kind: "advance";
      readonly merged: PrContext;
      readonly remaining: number;
      readonly state: QueueState;
    }
  | {
      readonly frontier: PrContext;
      readonly kind: "timeout";
      readonly state: QueueState;
      readonly unmergedCount: number;
    }
  | {
      readonly emit: boolean;
      readonly frontier: PrContext;
      readonly kind: "waiting";
      readonly reason:
        | {
            readonly kind: "pending-checks";
            readonly pending: NonEmpty<PendingCheck>;
          }
        | { readonly kind: "merge-queue"; readonly unmergedCount: number };
      readonly state: QueueState;
    };

export function evaluateQueue(
  state: QueueState,
  now: number,
  options: PollingOptions,
): QueueEvaluation {
  const active = activeRows(state);

  if (active.length === 0) {
    const merged = nonEmpty(
      orderedRows(state).flatMap((row) =>
        row.kind === "merged"
          ? [
              {
                context: row.context,
                kind: "merged-pr" as const,
                mergedAt: row.facts.mergedAt,
              },
            ]
          : [],
      ),
    );

    if (merged === null) {
      throw new Error("empty queue cannot complete");
    }

    return { kind: "complete", merged, state };
  }

  const rows = nonEmpty(active);

  if (rows === null) {
    throw new Error("active queue cannot be empty");
  }

  const decision = selectTierMajorStackDecision(rows, options.allowDraft);

  if (decision.kind === "blocker") {
    return { blocker: decision.blocker, kind: "blocker", state };
  }

  const frontier = rows[0].context;

  if (state.frontier !== null && state.frontier.number !== frontier.number) {
    return {
      frontier,
      kind: "advance",
      merged: state.frontier,
      remaining: active.length,
      state: { ...state, frontier, lastWaitKey: null },
    };
  }

  if (deadlinePassed(state.startedAt, options, now)) {
    return {
      frontier,
      kind: "timeout",
      state: { ...state, frontier },
      unmergedCount: active.length,
    };
  }

  const row = rows[0];

  const pending = row.kind === "open" && row.ci.kind === "ci-pending" ? row.ci.pending : null;

  const reason =
    pending === null
      ? ({ kind: "merge-queue", unmergedCount: active.length } as const)
      : ({ kind: "pending-checks", pending } as const);

  const key =
    reason.kind === "pending-checks"
      ? `pending:${frontier.number}:${reason.pending.length}`
      : `queue:${frontier.number}:${reason.unmergedCount}`;

  return {
    emit: state.lastWaitKey !== key,
    frontier,
    kind: "waiting",
    reason,
    state: { ...state, frontier, lastWaitKey: key },
  };
}

export async function runQueued(args: {
  readonly contexts: NonEmpty<PrContext>;
  readonly dependencies: RunDependencies;
  readonly options: PollingOptions;
}): Promise<QueueTerminalVerdict> {
  let state = createQueueState(args.contexts, args.dependencies.clock.now());
  const stamp = verdictFactory(args.dependencies.clock, "queued-stack");
  args.dependencies.emit(stamp({ kind: "QUEUE", queue: args.contexts, terminal: false }));

  const step = async (): Promise<StepResult<QueueTerminalVerdict>> => {
    state = planQueue(state, args.dependencies.clock.now());

    if (state.work === null) {
      const complete = evaluateQueue(state, args.dependencies.clock.now(), args.options);

      if (complete.kind !== "complete") {
        throw new Error("queue has no work while active");
      }

      return {
        kind: "terminal",
        verdict: stamp({
          exitCode: 0,
          kind: "COMPLETE",
          merged: complete.merged,
          queue: state.queue,
          terminal: true,
        }),
      };
    }

    const context =
      state.work.kind === "whole-stack-sweep" ? state.work.remaining[0] : state.work.frontier;

    const snapshot = await readSnapshot({
      allowDraft: args.options.allowDraft,
      context,
      pendingHistory: "omit",
      reader: args.dependencies.reader,
    });

    const applied = applyQueueSnapshot(
      state,
      snapshot,
      args.dependencies.clock.now(),
      args.options,
    );

    state = applied.state;

    if (applied.completedSweepRows !== null) {
      args.dependencies.emit(
        stamp({
          kind: "STATUS",
          reason: "whole-stack-sweep",
          rows: applied.completedSweepRows,
          terminal: false,
        }),
      );
    }

    if (state.work !== null) {
      return { kind: "continue" };
    }

    const evaluation = evaluateQueue(state, args.dependencies.clock.now(), args.options);

    state = evaluation.state;

    switch (evaluation.kind) {
      case "complete":
        return {
          kind: "terminal",
          verdict: stamp({
            exitCode: 0,
            kind: "COMPLETE",
            merged: evaluation.merged,
            queue: state.queue,
            terminal: true,
          }),
        };
      case "blocker":
        return {
          kind: "terminal",
          verdict: blockerVerdict(stamp, evaluation.blocker),
        };
      case "advance":
        args.dependencies.emit(
          stamp({
            frontier: evaluation.frontier,
            kind: "ADVANCE",
            merged: evaluation.merged,
            remaining: evaluation.remaining,
            terminal: false,
          }),
        );

        return { kind: "continue" };
      case "timeout":
        return {
          kind: "terminal",
          verdict: stamp({
            exitCode: 5,
            kind: "TIMEOUT",
            reason: {
              frontier: evaluation.frontier,
              kind: "queued-stack",
              unmergedCount: evaluation.unmergedCount,
            },
            terminal: true,
          }),
        };
      case "waiting":
        if (evaluation.emit) {
          args.dependencies.emit(
            stamp({
              frontier: evaluation.frontier,
              kind: "WAITING",
              reason: evaluation.reason,
              terminal: false,
            }),
          );
        }

        return { kind: "sleep", seconds: args.options.interval };
      default: {
        const exhaustive: never = evaluation;

        return exhaustive;
      }
    }
  };

  return pollUntilTerminal({
    dependencies: args.dependencies,
    options: args.options,
    stamp,
    step,
  });
}
