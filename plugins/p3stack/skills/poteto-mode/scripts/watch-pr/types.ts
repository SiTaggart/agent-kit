import { isInteger, type Json } from "./json.ts";

declare const prNumberBrand: unique symbol;

export type PrNumber = number & { readonly [prNumberBrand]: "PrNumber" };

export type NonEmpty<T> = readonly [T, ...Array<T>];

export function nonEmpty<T>(items: ReadonlyArray<T>): NonEmpty<T> | null {
  return items.length === 0 ? null : [items[0], ...items.slice(1)];
}

export function parsePrNumber(value: Json, label = "PR number"): PrNumber {
  if (!isInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer`);
  }

  // SAFETY: isInteger proved value is an integer, and the range check proved it is positive.
  return value as PrNumber;
}

export interface Repository {
  readonly owner: string;
  readonly repo: string;
}

export interface PrContext extends Repository {
  readonly number: PrNumber;
}

export type MergeStateStatus =
  | "BEHIND"
  | "BLOCKED"
  | "CLEAN"
  | "CONFLICTING"
  | "DIRTY"
  | "DRAFT"
  | "HAS_HOOKS"
  | "UNKNOWN"
  | "UNSTABLE";

export type RollupState = "ERROR" | "EXPECTED" | "FAILURE" | "PENDING" | "SUCCESS" | null;

export type ReviewDecision = "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | null;

export interface PullRequestFacts {
  readonly baseRefName: string;
  readonly context: PrContext;
  readonly headRefName: string;
  readonly headRefOid: string | null;
  readonly isDraft: boolean;
  readonly mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
  readonly mergedAt: string | null;
  readonly mergeStateStatus: MergeStateStatus;
  readonly reviewDecision: ReviewDecision;
  readonly state: "OPEN" | "CLOSED" | "MERGED";
}

export interface OpenPullRequest {
  readonly baseRefName: string;
  readonly headRefName: string;
  readonly isCrossRepository: boolean;
  readonly number: PrNumber;
}

export interface ReviewComment {
  readonly authorLogin: string | null;
  readonly body: string;
  readonly createdAt: string;
  readonly line: number | null;
  readonly path: string | null;
}

export interface ReviewThread {
  readonly bugbotReviewPasses: number;
  readonly firstComment: ReviewComment | null;
  readonly id: string;
  readonly isBugbot: boolean;
}

interface CheckDetails {
  readonly description: string;
  readonly link: string;
  readonly name: string;
  readonly reportedState: string;
  readonly workflow: string;
}

export type Check =
  | (CheckDetails & { readonly kind: "passed" })
  | (CheckDetails & { readonly kind: "skipped" })
  | (CheckDetails & { readonly kind: "failed" })
  | (CheckDetails & { readonly kind: "pending" })
  | (CheckDetails & {
      readonly kind: "code-review-gate";
      readonly name: "Code Review Gate";
    });

export type FailedCheck = Extract<Check, { readonly kind: "failed" }>;

export type PendingCheck = Extract<Check, { readonly kind: "pending" }>;

export interface CheckRead {
  readonly checks: NonEmpty<Check>;
  readonly source: "gh-pr-checks" | "graphql-rollup";
}

export interface CommitRollup {
  readonly oid: string;
  readonly state: RollupState;
}

export interface GitHubMergeRefusal {
  readonly headRollupState: "ERROR" | "FAILURE";
  readonly kind: "refused";
  readonly mergeStateStatus: "BLOCKED";
}

export type GitHubMergeAllowed =
  | {
      readonly basis: "merge-state";
      readonly headRollupState: RollupState;
      readonly kind: "allowed";
      readonly mergeStateStatus: Exclude<MergeStateStatus, "BLOCKED">;
    }
  | {
      readonly basis: "rollup";
      readonly headRollupState: Exclude<RollupState, "ERROR" | "FAILURE">;
      readonly kind: "allowed";
      readonly mergeStateStatus: "BLOCKED";
    };

export type GitHubMergeAssessment = GitHubMergeAllowed | GitHubMergeRefusal;

interface CiBase {
  readonly all: NonEmpty<Check>;
  readonly hadPreviousPassingCi: boolean;
  readonly source: CheckRead["source"];
}

export type CiFailing = CiBase & {
  readonly failed: NonEmpty<FailedCheck>;
  readonly github: GitHubMergeAssessment;
  readonly kind: "ci-failing";
  readonly pending: ReadonlyArray<PendingCheck>;
};

export type CiGithubRejected = CiBase & {
  readonly failed: readonly [];
  readonly github: GitHubMergeRefusal;
  readonly kind: "ci-github-rejected";
  readonly pending: ReadonlyArray<PendingCheck>;
};

export type CiPending = CiBase & {
  readonly failed: readonly [];
  readonly kind: "ci-pending";
  readonly pending: NonEmpty<PendingCheck>;
};

export type CiClean = CiBase & {
  readonly failed: readonly [];
  readonly github: GitHubMergeAllowed;
  readonly kind: "ci-clean";
  readonly pending: readonly [];
};

export type CiState = CiFailing | CiGithubRejected | CiPending | CiClean;

export type PrSnapshot =
  | {
      readonly context: PrContext;
      readonly facts: PullRequestFacts;
      readonly kind: "merged" | "closed";
    }
  | {
      readonly ci: CiState;
      readonly context: PrContext;
      readonly facts: PullRequestFacts;
      readonly kind: "open";
      readonly reviewAutomationRunning: boolean;
      readonly threads: ReadonlyArray<ReviewThread>;
    };

export interface ReadyPr {
  readonly context: PrContext;
  readonly kind: "ready-pr";
  readonly proof: {
    readonly ci: CiClean;
    readonly gate: {
      readonly draft: "not-draft" | "draft-allowed";
      readonly reviewDecision: Exclude<ReviewDecision, "CHANGES_REQUESTED">;
      readonly state: "OPEN";
    };
    readonly mergeability: "clear";
    readonly threads: readonly [];
  };
}

export interface MergedPr {
  readonly context: PrContext;
  readonly kind: "merged-pr";
  readonly mergedAt: string | null;
}

export type MergeGateReason = "closed-without-merge" | "draft-pr" | "changes-requested";

export type MergeBlocker =
  | {
      readonly facts: PullRequestFacts;
      readonly kind: "merge-conflicts";
      readonly pr: PrContext;
    }
  | {
      readonly kind: "review-threads";
      readonly pr: PrContext;
      readonly threads: NonEmpty<ReviewThread>;
    }
  | {
      readonly ci: CiFailing | CiGithubRejected;
      readonly kind: "failing-checks";
      readonly pr: PrContext;
    }
  | {
      readonly kind: "merge-gate";
      readonly pr: PrContext;
      readonly reason: MergeGateReason;
    };

export type QueryFailure =
  | {
      readonly detail: string;
      readonly kind: "json-parse";
      readonly retryable: true;
    }
  | {
      readonly detail: string;
      readonly kind: "missing-key";
      readonly rawValue?: string;
      readonly retryable: true;
    }
  | {
      readonly code: number;
      readonly detail: string;
      readonly kind: "command-exit";
      readonly retryable: true;
    }
  | {
      readonly detail: string;
      readonly kind: "checks-unavailable";
      readonly retryable: true;
    }
  | {
      readonly detail: string;
      readonly kind: "invalid-context-url";
      readonly rawValue: string;
      readonly retryable: false;
    };

/**
 * `frontier` names the lowest unmerged PR that is actually waiting, and
 * `pending` is that PR's checks only. Pooling every row's pending under the
 * bottom PR's number misattributed upstack waits to the frontier.
 *
 * This decision serves single and `--stack` mode. Queued mode deliberately
 * reports its own merge frontier instead: when that PR is blocker-free it
 * emits a merge-queue wait that ignores upstack pending, because upstack
 * checks do not block the frontier's merge. That is the Python watcher's
 * contract, not an attribution bug.
 */
export interface WaitingDecision {
  readonly frontier: PrContext;
  readonly kind: "waiting";
  readonly pending: NonEmpty<PendingCheck>;
}

export type PrDecision =
  | { readonly blocker: MergeBlocker; readonly kind: "blocker" }
  | WaitingDecision
  | { readonly kind: "ready"; readonly pr: ReadyPr }
  | { readonly kind: "merged"; readonly pr: MergedPr };

export type StackDecision =
  | { readonly blocker: MergeBlocker; readonly kind: "blocker" }
  | WaitingDecision
  | { readonly kind: "clear"; readonly prs: NonEmpty<ReadyPr | MergedPr> };

export type WatchMode = "single" | "stack" | "queued-stack";

interface EventBase<K extends string, M extends WatchMode = WatchMode> {
  readonly kind: K;
  readonly mode: M;
  readonly observedAt: string;
  readonly schemaVersion: 1;
  readonly sequence: number;
}

interface Progress<K extends string, M extends WatchMode = WatchMode> extends EventBase<K, M> {
  readonly terminal: false;
}

interface Terminal<
  K extends string,
  C extends number,
  M extends WatchMode = WatchMode,
> extends EventBase<K, M> {
  readonly exitCode: C;
  readonly terminal: true;
}

export type ProgressVerdict =
  | (Progress<"QUEUE", "queued-stack"> & {
      readonly queue: NonEmpty<PrContext>;
    })
  | (Progress<"STATUS", "stack" | "queued-stack"> & {
      readonly reason: "poll" | "whole-stack-sweep";
      readonly rows: NonEmpty<PrSnapshot>;
    })
  | (Progress<"WAITING"> & {
      readonly frontier: PrContext;
      readonly reason:
        | {
            readonly kind: "pending-checks";
            readonly pending: NonEmpty<PendingCheck>;
          }
        | { readonly kind: "merge-queue"; readonly unmergedCount: number };
    })
  | (Progress<"ADVANCE", "queued-stack"> & {
      readonly frontier: PrContext;
      readonly merged: PrContext;
      readonly remaining: number;
    })
  | (Progress<"RETRY"> & {
      readonly consecutiveFailures: number;
      readonly failure: QueryFailure;
      readonly retryInSeconds: number;
    });

export type BlockerVerdict =
  | (Terminal<"BLOCKER", 2> & {
      readonly blocker: Extract<MergeBlocker, { readonly kind: "merge-conflicts" }>;
    })
  | (Terminal<"BLOCKER", 3> & {
      readonly blocker: Extract<MergeBlocker, { readonly kind: "review-threads" }>;
    })
  | (Terminal<"BLOCKER", 4> & {
      readonly blocker: Extract<MergeBlocker, { readonly kind: "failing-checks" }>;
    })
  | (Terminal<"BLOCKER", 6> & {
      readonly blocker: Extract<MergeBlocker, { readonly kind: "merge-gate" }>;
    })
  | (Terminal<"BLOCKER", 7> & {
      readonly blocker: {
        readonly failure: QueryFailure;
        readonly failures: number;
        readonly kind: "status-query";
      };
    });

export type TimeoutVerdict = Terminal<"TIMEOUT", 5> & {
  readonly reason:
    | {
        readonly kind: "pending-checks";
        readonly pending: NonEmpty<PendingCheck>;
      }
    | { readonly failure: QueryFailure; readonly kind: "status-unavailable" }
    | {
        readonly frontier: PrContext;
        readonly kind: "queued-stack";
        readonly unmergedCount: number;
      };
};

export type TerminalVerdict =
  | (Terminal<"STATUS", 0> & {
      readonly reason: "status-only";
      readonly rows: NonEmpty<PrSnapshot>;
    })
  | (Terminal<"READY", 0, "single" | "stack"> & {
      readonly scope:
        | { readonly kind: "single"; readonly pr: ReadyPr | MergedPr }
        | {
            readonly kind: "stack";
            readonly prs: NonEmpty<ReadyPr | MergedPr>;
          };
    })
  | (Terminal<"COMPLETE", 0, "queued-stack"> & {
      readonly merged: NonEmpty<MergedPr>;
      readonly queue: NonEmpty<PrContext>;
    })
  | BlockerVerdict
  | TimeoutVerdict;

export type WatcherVerdict = ProgressVerdict | TerminalVerdict;

export type ExitCode = TerminalVerdict["exitCode"];

export type QueueTerminalVerdict =
  | Extract<TerminalVerdict, { readonly kind: "COMPLETE" }>
  | BlockerVerdict
  | TimeoutVerdict;

export type ChecksFastPath =
  | { readonly checks: ReadonlyArray<Check>; readonly kind: "checks" }
  | {
      readonly exitCode: number;
      readonly kind: "unusable";
      readonly stderr: string;
    };

export interface RollupPage {
  readonly checks: ReadonlyArray<Check>;
  readonly endCursor: string | null;
}

export interface RawReviewThread {
  readonly firstComment: ReviewComment | null;
  readonly id: string;
  readonly resolved: boolean;
}

export interface ReviewThreadPage {
  readonly endCursor: string | null;
  readonly threads: ReadonlyArray<RawReviewThread>;
}

export interface GitHubReader {
  checkRollupPage(context: PrContext, after: string | null): Promise<RollupPage>;
  checksFastPath(context: PrContext): Promise<ChecksFastPath>;
  commitRollups(context: PrContext): Promise<ReadonlyArray<CommitRollup>>;
  currentPr(pr: PrNumber | null): Promise<PrContext>;
  openPullRequests(repository: Repository): Promise<ReadonlyArray<OpenPullRequest>>;
  originRepo(): Promise<Repository | null>;
  pullRequest(context: PrContext): Promise<PullRequestFacts>;
  reviewThreadPage(context: PrContext, after: string | null): Promise<ReviewThreadPage>;
}

export interface PollingOptions {
  readonly allowDraft: boolean;
  readonly interval: number;
  readonly maxQueryErrors: number;
  readonly sweepInterval: number;
  readonly timeout: number;
}
