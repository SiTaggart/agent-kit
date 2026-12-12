import type {
  Check,
  ChecksFastPath,
  CommitRollup,
  GitHubReader,
  OpenPullRequest,
  PrContext,
  PullRequestFacts,
  Repository,
  RawReviewThread,
  ReviewThread,
  ReviewThreadPage,
  RollupPage,
} from "./types.ts";
import { parsePrNumber } from "./types.ts";

export interface FakeReaderOptions {
  readonly commitRollups?: ReadonlyArray<CommitRollup>;
  readonly current?: PrContext;
  readonly facts?: Partial<Omit<PullRequestFacts, "context">>;
  readonly fastPath?: ChecksFastPath;
  readonly openPullRequests?: ReadonlyArray<OpenPullRequest>;
  readonly origin?: Repository | null;
  readonly rollupPages?: ReadonlyArray<RollupPage>;
  readonly threadPages?: ReadonlyArray<ReviewThreadPage>;
  readonly threads?: ReadonlyArray<ReviewThread>;
}

function toRawThread(thread: ReviewThread): RawReviewThread {
  return { firstComment: thread.firstComment, id: thread.id, resolved: false };
}

export function passingCheck(name = "ci"): Check {
  return {
    description: "",
    kind: "passed",
    link: "",
    name,
    reportedState: "SUCCESS",
    workflow: "",
  };
}

export function pendingCheck(name = "ci"): Check {
  return {
    description: "",
    kind: "pending",
    link: "",
    name,
    reportedState: "PENDING",
    workflow: "",
  };
}

export function failedCheck(name = "ci"): Check {
  return {
    description: "",
    kind: "failed",
    link: "",
    name,
    reportedState: "FAILURE",
    workflow: "",
  };
}

export function fakeReader(
  options: FakeReaderOptions = {},
): GitHubReader & { readonly calls: ReadonlyArray<string> } {
  const calls: Array<string> = [];

  const context = options.current ?? {
    number: parsePrNumber(1),
    owner: "owner",
    repo: "repo",
  };

  const defaults: PullRequestFacts = {
    baseRefName: "main",
    context,
    headRefName: "feature",
    headRefOid: "head",
    isDraft: false,
    mergeable: "MERGEABLE",
    mergedAt: null,
    mergeStateStatus: "CLEAN",
    reviewDecision: "APPROVED",
    state: "OPEN",
  };

  let page = 0;
  let threadPage = 0;

  return {
    calls,
    async checkRollupPage(_requested, after) {
      calls.push(`checkRollupPage:${after ?? "null"}`);

      return options.rollupPages?.[page++] ?? { checks: [], endCursor: null };
    },
    async checksFastPath() {
      calls.push("checksFastPath");

      return options.fastPath ?? { checks: [passingCheck()], kind: "checks" };
    },
    async commitRollups() {
      calls.push("commitRollups");

      return options.commitRollups ?? [{ oid: "head", state: "SUCCESS" }];
    },
    async currentPr(pr) {
      calls.push("currentPr");

      return { ...context, number: pr ?? context.number };
    },
    async openPullRequests() {
      calls.push("openPullRequests");

      return options.openPullRequests ?? [];
    },
    async originRepo() {
      calls.push("originRepo");

      return options.origin === undefined ? { owner: "owner", repo: "repo" } : options.origin;
    },
    async pullRequest(requested) {
      calls.push("pullRequest");

      return { ...defaults, ...options.facts, context: requested };
    },
    async reviewThreadPage(_requested, after) {
      calls.push(`reviewThreadPage:${after ?? "null"}`);

      return (
        options.threadPages?.[threadPage++] ?? {
          endCursor: null,
          threads: (options.threads ?? []).map(toRawThread),
        }
      );
    },
  };
}
