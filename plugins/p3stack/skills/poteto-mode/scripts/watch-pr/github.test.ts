import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ChecksUnavailable,
  WatcherQueryError,
  buildReviewThreads,
  mapRollupNode,
  orderStack,
  parseFastCheck,
  parsePullRequest,
  parseReviewThreadPage,
  resolveChecks,
  resolveContext,
  resolveReviewThreads,
} from "./github.ts";
import { fakeReader, failedCheck, passingCheck, pendingCheck } from "./fakes.test-helper.ts";
import { parsePrNumber } from "./types.ts";

const context = {
  number: parsePrNumber(42),
  owner: "owner",
  repo: "repo",
};

describe("checks fallback chain", () => {
  it("uses a non-empty fast-path result without a rollup query", async () => {
    const reader = fakeReader({
      fastPath: { checks: [passingCheck("fast")], kind: "checks" },
    });

    const read = await resolveChecks(reader, context);
    expect(read.source).toBe("gh-pr-checks");
    expect(read.checks.map((check) => check.name)).toEqual(["fast"]);
    expect(reader.calls).toEqual(["checksFastPath"]);
  });

  it("paginates GraphQL when the fast path is unusable", async () => {
    const reader = fakeReader({
      fastPath: { exitCode: 8, kind: "unusable", stderr: "" },
      rollupPages: [
        { checks: [passingCheck("first")], endCursor: "next" },
        { checks: [failedCheck("second")], endCursor: null },
      ],
    });

    const read = await resolveChecks(reader, context);
    expect(read.source).toBe("graphql-rollup");
    expect(read.checks.map((check) => check.name)).toEqual(["first", "second"]);
    expect(reader.calls).toEqual([
      "checksFastPath",
      "checkRollupPage:null",
      "checkRollupPage:next",
    ]);
  });

  it("falls back when valid fast-path JSON represented an empty list", async () => {
    const reader = fakeReader({
      fastPath: { checks: [], kind: "checks" },
      rollupPages: [{ checks: [pendingCheck("fallback")], endCursor: null }],
    });

    expect((await resolveChecks(reader, context)).checks[0].name).toBe("fallback");
    expect(reader.calls).toEqual(["checksFastPath", "checkRollupPage:null"]);
  });

  it("fails closed when both paths are empty", async () => {
    const reader = fakeReader({
      fastPath: {
        exitCode: 8,
        kind: "unusable",
        stderr: "credential cannot read checks",
      },
    });

    expect(resolveChecks(reader, context)).rejects.toBeInstanceOf(ChecksUnavailable);
    expect(reader.calls).toEqual(["checksFastPath", "checkRollupPage:null"]);
  });
});

describe("rollup node mapping", () => {
  it("maps terminal and non-terminal CheckRun states fail closed", () => {
    const cases = [
      ["IN_PROGRESS", null, "pending", "PENDING"],
      ["COMPLETED", "SUCCESS", "passed", "SUCCESS"],
      ["COMPLETED", "NEUTRAL", "skipped", "NEUTRAL"],
      ["COMPLETED", "SKIPPED", "skipped", "SKIPPED"],
      ["COMPLETED", "ACTION_REQUIRED", "failed", "ACTION_REQUIRED"],
      ["COMPLETED", "TIMED_OUT", "failed", "FAILURE"],
      ["COMPLETED", "FUTURE_VALUE", "failed", "FAILURE"],
    ] as const;

    for (const [status, conclusion, kind, reportedState] of cases) {
      expect(
        mapRollupNode({
          __typename: "CheckRun",
          conclusion,
          name: "ci",
          status,
        }),
      ).toMatchObject({ kind, reportedState });
    }
  });

  it("classifies an in-progress Code Review Gate from the rollup as the gate", () => {
    expect(
      mapRollupNode({
        __typename: "CheckRun",
        conclusion: null,
        name: "Code Review Gate",
        status: "IN_PROGRESS",
      }),
    ).toMatchObject({ kind: "code-review-gate" });
    expect(
      mapRollupNode({
        __typename: "StatusContext",
        context: "Code Review Gate",
        state: "PENDING",
      }),
    ).toMatchObject({ kind: "code-review-gate" });
  });

  it("classifies a Code Review Gate waiting on an owner approval as the gate", () => {
    expect(
      mapRollupNode({
        __typename: "CheckRun",
        conclusion: "ACTION_REQUIRED",
        description: "1 of 2 policies",
        name: "Code Review Gate",
        status: "COMPLETED",
      }),
    ).toMatchObject({
      kind: "code-review-gate",
      reportedState: "ACTION_REQUIRED",
    });
  });

  it("classifies a fast-path Code Review Gate waiting on an owner approval as the gate", () => {
    expect(
      parseFastCheck({
        bucket: "fail",
        name: "Code Review Gate",
        state: "ACTION_REQUIRED",
      }),
    ).toMatchObject({
      kind: "code-review-gate",
      reportedState: "ACTION_REQUIRED",
    });
    expect(parseFastCheck({ bucket: "fail", name: "ci", state: "ACTION_REQUIRED" })).toMatchObject({
      kind: "failed",
      reportedState: "ACTION_REQUIRED",
    });
  });

  it("maps StatusContext states and drops unknown typenames", () => {
    expect(
      mapRollupNode({
        __typename: "StatusContext",
        context: "ci",
        state: "EXPECTED",
      }),
    ).toMatchObject({ kind: "pending", reportedState: "PENDING" });
    expect(
      mapRollupNode({
        __typename: "StatusContext",
        context: "ci",
        state: "FUTURE_VALUE",
      }),
    ).toMatchObject({ kind: "failed", reportedState: "FUTURE_VALUE" });
    expect(mapRollupNode({ __typename: "FutureNode" })).toBeNull();
  });
});

describe("closed enum parsing", () => {
  const rawPullRequest = {
    baseRefName: "main",
    headRefName: "feature",
    headRefOid: "head",
    isDraft: false,
    mergeable: "MERGEABLE",
    mergedAt: null,
    mergeStateStatus: "CLEAN",
    reviewDecision: "APPROVED",
    state: "OPEN",
  };

  it("accepts mergeStateStatus CONFLICTING", () => {
    expect(
      parsePullRequest({ ...rawPullRequest, mergeStateStatus: "CONFLICTING" }, context)
        .mergeStateStatus,
    ).toBe("CONFLICTING");
  });

  it("reads gh's empty reviewDecision as no decision rather than a parse failure", () => {
    expect(
      parsePullRequest({ ...rawPullRequest, reviewDecision: "" }, context).reviewDecision,
    ).toBeNull();
  });

  it("still rejects an unknown reviewDecision", () => {
    expect(() => parsePullRequest({ ...rawPullRequest, reviewDecision: "MAYBE" }, context)).toThrow(
      WatcherQueryError,
    );
  });

  it("rejects unknown enum values as retryable errors carrying the raw value", () => {
    try {
      parsePullRequest({ ...rawPullRequest, mergeStateStatus: "FUTURE_STATE" }, context);
      throw new Error("expected parser to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(WatcherQueryError);

      if (!(error instanceof WatcherQueryError)) {
        throw error;
      }

      expect(error.failure).toMatchObject({
        kind: "missing-key",
        rawValue: '"FUTURE_STATE"',
        retryable: true,
      });
    }
  });
});

it("annotates Bugbot threads with distinct review-pass counts", () => {
  const response = {
    data: {
      repository: {
        pullRequest: {
          reviewThreads: {
            nodes: [
              {
                comments: {
                  nodes: [
                    {
                      author: { login: "bugbot" },
                      body: "RUN_ID: run-1",
                      createdAt: "now",
                      line: 1,
                      path: "a.ts",
                    },
                  ],
                },
                id: "one",
                isResolved: false,
              },
              {
                comments: {
                  nodes: [
                    {
                      author: { login: "cursor" },
                      body: "CURSOR_AUTOMATION_ID: run-2 severity high",
                      createdAt: "now",
                      line: null,
                      path: null,
                    },
                  ],
                },
                id: "two",
                isResolved: false,
              },
              {
                comments: {
                  nodes: [
                    {
                      author: { login: "bugbot" },
                      body: "RUN_ID: run-3",
                      createdAt: "now",
                      line: null,
                      path: null,
                    },
                  ],
                },
                id: "resolved",
                isResolved: true,
              },
            ],
            pageInfo: { endCursor: null, hasNextPage: false },
          },
        },
      },
    },
  };

  const threads = buildReviewThreads(parseReviewThreadPage(response).threads);
  expect(threads).toHaveLength(2);
  expect(threads.map((thread) => thread.isBugbot)).toEqual([true, true]);
  expect(threads.map((thread) => thread.bugbotReviewPasses)).toEqual([3, 3]);
});

const reviewThread = (id: string, resolved = false) => ({
  firstComment: {
    authorLogin: "someone",
    body: "please fix",
    createdAt: "now",
    line: 1,
    path: "a.ts",
  },
  id,
  resolved,
});

const bugbotThread = (id: string, runId: string) => ({
  firstComment: {
    authorLogin: "bugbot",
    body: `RUN_ID: ${runId}`,
    createdAt: "now",
    line: 1,
    path: "a.ts",
  },
  id,
  resolved: false,
});

describe("review thread pagination", () => {
  it("keeps walking pages until the cursor is exhausted", async () => {
    const reader = fakeReader({
      threadPages: [
        { endCursor: "next", threads: [reviewThread("one")] },
        { endCursor: "last", threads: [reviewThread("two")] },
        { endCursor: null, threads: [reviewThread("three")] },
      ],
    });

    const threads = await resolveReviewThreads(reader, context);
    expect(threads.map((item) => item.id)).toEqual(["one", "two", "three"]);
    expect(reader.calls).toEqual([
      "reviewThreadPage:null",
      "reviewThreadPage:next",
      "reviewThreadPage:last",
    ]);
  });

  it("sees an unresolved thread that sits past the first page", async () => {
    const reader = fakeReader({
      threadPages: [
        { endCursor: "next", threads: [reviewThread("early", true)] },
        { endCursor: null, threads: [reviewThread("late")] },
      ],
    });

    const threads = await resolveReviewThreads(reader, context);
    expect(threads.map((item) => item.id)).toEqual(["late"]);
  });

  it("stops after a single page when the cursor is exhausted", async () => {
    const reader = fakeReader({
      threadPages: [{ endCursor: null, threads: [reviewThread("only")] }],
    });

    expect((await resolveReviewThreads(reader, context)).length).toBe(1);
    expect(reader.calls).toEqual(["reviewThreadPage:null"]);
  });

  it("counts Bugbot review passes across every page", async () => {
    const reader = fakeReader({
      threadPages: [
        { endCursor: "next", threads: [bugbotThread("one", "run-1")] },
        { endCursor: null, threads: [bugbotThread("two", "run-2")] },
      ],
    });

    const threads = await resolveReviewThreads(reader, context);
    expect(threads.map((item) => item.bugbotReviewPasses)).toEqual([2, 2]);
  });

  it("drops resolved threads from later pages too", async () => {
    const reader = fakeReader({
      threadPages: [
        { endCursor: "next", threads: [reviewThread("one")] },
        { endCursor: null, threads: [reviewThread("two", true)] },
      ],
    });

    expect((await resolveReviewThreads(reader, context)).map((item) => item.id)).toEqual(["one"]);
  });

  it("rejects a page that omits pageInfo instead of assuming one page", async () => {
    const response = {
      data: {
        repository: {
          pullRequest: { reviewThreads: { nodes: [] } },
        },
      },
    };

    expect(() => parseReviewThreadPage(response)).toThrow(WatcherQueryError);
  });
});

describe("context and stack discovery", () => {
  it("returns a fully explicit context without any reader call", async () => {
    const reader = fakeReader();
    expect(
      await resolveContext({
        owner: "explicit",
        pr: context.number,
        reader,
        repo: "repo",
      }),
    ).toEqual({ number: context.number, owner: "explicit", repo: "repo" });
    expect(reader.calls).toEqual([]);
  });

  it("uses the local origin before currentPr for an explicit number", async () => {
    const reader = fakeReader({ origin: { owner: "local", repo: "checkout" } });
    expect(
      await resolveContext({
        owner: null,
        pr: context.number,
        reader,
        repo: null,
      }),
    ).toEqual({ number: context.number, owner: "local", repo: "checkout" });
    expect(reader.calls).toEqual(["originRepo"]);
  });

  it("orders the connected stack bottom-to-top", () => {
    const ordered = orderStack(context, [
      {
        baseRefName: "main",
        headRefName: "base-feature",
        isCrossRepository: false,
        number: parsePrNumber(41),
      },
      {
        baseRefName: "base-feature",
        headRefName: "feature",
        isCrossRepository: false,
        number: context.number,
      },
      {
        baseRefName: "feature",
        headRefName: "upstack",
        isCrossRepository: false,
        number: parsePrNumber(43),
      },
    ]);

    expect(ordered.map((item) => Number(item.number))).toEqual([41, 42, 43]);
  });
  it("does not use a fork's same-named head as a stack parent", () => {
    const ordered = orderStack(context, [
      {
        baseRefName: "main",
        headRefName: "base-feature",
        isCrossRepository: true,
        number: parsePrNumber(41),
      },
      {
        baseRefName: "base-feature",
        headRefName: "feature",
        isCrossRepository: false,
        number: context.number,
      },
    ]);

    expect(ordered.map((item) => Number(item.number))).toEqual([42]);
  });

  it("does not attach upstream branch children to a fork head", () => {
    const ordered = orderStack(context, [
      {
        baseRefName: "main",
        headRefName: "feature",
        isCrossRepository: true,
        number: context.number,
      },
      {
        baseRefName: "feature",
        headRefName: "upstack",
        isCrossRepository: false,
        number: parsePrNumber(43),
      },
    ]);

    expect(ordered.map((item) => Number(item.number))).toEqual([42]);
  });

  it("terminates when an unrelated fork opens main against main", () => {
    // Bound the subprocess so this regression reports a failure instead of hanging the suite.
    const program = `import { orderStack } from ${JSON.stringify(import.meta.dir + "/github.ts")};
      console.log(JSON.stringify(orderStack(${JSON.stringify(context)}, [
        { number: 41, headRefName: "main", baseRefName: "main", isCrossRepository: true },
        { number: 42, headRefName: "feature", baseRefName: "main", isCrossRepository: false }
      ])));`;

    const child = spawnSync(process.execPath, ["-e", program], { encoding: "utf8", timeout: 2000 });
    expect(child.error).toBeUndefined();
    expect(child.status).toBe(0);
    expect(JSON.parse(child.stdout).map((item: { number: number }) => item.number)).toEqual([42]);
  });

  it("requests and parses fork identity from gh before stack discovery", () => {
    const directory = mkdtempSync(join(tmpdir(), "watch-pr-fork-"));

    try {
      writeFileSync(
        join(directory, "gh"),
        `#!/bin/sh
case "$*" in
  *number,headRefName,baseRefName,isCrossRepository*) ;;
  *) exit 2 ;;
esac
printf '%s\\n' '[{"number":42,"headRefName":"feature","baseRefName":"main","isCrossRepository":true}]'
`,
        { mode: 0o755 },
      );

      const program = `import { GhGitHubReader } from ${JSON.stringify(import.meta.dir + "/github.ts")};
        console.log(JSON.stringify(await new GhGitHubReader().openPullRequests({ owner: "owner", repo: "repo" })));`;

      const child = spawnSync(process.execPath, ["-e", program], {
        encoding: "utf8",
        env: { ...process.env, PATH: directory + ":" + process.env.PATH },
        timeout: 2000,
      });

      expect(child.error).toBeUndefined();
      expect(child.status).toBe(0);
      expect(JSON.parse(child.stdout)).toEqual([
        { baseRefName: "main", headRefName: "feature", isCrossRepository: true, number: 42 },
      ]);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });
});
