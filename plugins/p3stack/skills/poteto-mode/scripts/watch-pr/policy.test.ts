import { describe, expect, it } from "bun:test";
import { WatcherQueryError } from "./github.ts";
import {
  applyQueueSnapshot,
  assessGitHubMerge,
  classifyPr,
  createQueueState,
  evaluateQueue,
  planQueue,
  queryBackoffSeconds,
  readSnapshot,
  runQueued,
  runSimple,
  selectTierMajorStackDecision,
} from "./policy.ts";
import { fakeReader, failedCheck, passingCheck, pendingCheck } from "./fakes.test-helper.ts";
import type {
  GitHubReader,
  NonEmpty,
  PollingOptions,
  PrContext,
  ProgressVerdict,
  PullRequestFacts,
  RollupState,
} from "./types.ts";
import { parsePrNumber } from "./types.ts";

const context = (number: number): PrContext => ({
  number: parsePrNumber(number),
  owner: "owner",
  repo: "repo",
});

const options = {
  allowDraft: false,
  interval: 10,
  maxQueryErrors: 5,
  sweepInterval: 300,
  timeout: 0,
} satisfies PollingOptions;

describe("readiness truth table", () => {
  it("covers every specified row and every UNKNOWN rollup value", () => {
    const cases: ReadonlyArray<
      [PullRequestFacts["mergeStateStatus"], RollupState, "allowed" | "refused"]
    > = [
      ["BLOCKED", "FAILURE", "refused"],
      ["BLOCKED", "ERROR", "refused"],
      ["BLOCKED", "PENDING", "allowed"],
      ["UNSTABLE", "FAILURE", "allowed"],
      ["UNKNOWN", "ERROR", "allowed"],
      ["UNKNOWN", "EXPECTED", "allowed"],
      ["UNKNOWN", "FAILURE", "allowed"],
      ["UNKNOWN", "PENDING", "allowed"],
      ["UNKNOWN", "SUCCESS", "allowed"],
      ["UNKNOWN", null, "allowed"],
      ["CLEAN", "SUCCESS", "allowed"],
    ];

    for (const [mergeStateStatus, headRollupState, expected] of cases) {
      expect(assessGitHubMerge({ headRollupState, mergeStateStatus }).kind).toBe(expected);
    }
  });

  it("turns a clean visible list plus GitHub refusal into an explicit CI blocker", async () => {
    const reader = fakeReader({
      commitRollups: [{ oid: "head", state: "FAILURE" }],
      facts: { mergeStateStatus: "BLOCKED" },
      fastPath: { checks: [passingCheck()], kind: "checks" },
    });

    const snapshot = await readSnapshot({
      allowDraft: false,
      context: context(1),
      pendingHistory: "include",
      reader,
    });

    expect(snapshot.kind).toBe("open");

    if (snapshot.kind !== "open") {
      throw new Error("expected open snapshot");
    }

    expect(snapshot.ci.kind).toBe("ci-github-rejected");
    expect(classifyPr(snapshot)).toMatchObject({
      blocker: { kind: "failing-checks" },
      kind: "blocker",
    });
  });
});

describe("snapshot query planning", () => {
  it("does not query commit rollups while queued checks are pending", async () => {
    const reader = fakeReader({
      fastPath: { checks: [pendingCheck()], kind: "checks" },
    });

    const snapshot = await readSnapshot({
      allowDraft: false,
      context: context(2),
      pendingHistory: "omit",
      reader,
    });

    expect(snapshot.kind).toBe("open");

    if (snapshot.kind !== "open") {
      throw new Error("expected open snapshot");
    }

    expect(snapshot.ci.kind).toBe("ci-pending");
    expect(reader.calls).toEqual(["pullRequest", "reviewThreadPage:null", "checksFastPath"]);
  });

  it("queries rollups for settled and failed lists", async () => {
    const settled = fakeReader();
    await readSnapshot({
      allowDraft: false,
      context: context(3),
      pendingHistory: "omit",
      reader: settled,
    });
    expect(settled.calls).toContain("commitRollups");

    const failed = fakeReader({
      fastPath: { checks: [failedCheck()], kind: "checks" },
    });

    await readSnapshot({
      allowDraft: false,
      context: context(4),
      pendingHistory: "omit",
      reader: failed,
    });
    expect(failed.calls).toContain("commitRollups");
  });

  it("short-circuits merged rows before threads and checks", async () => {
    const reader = fakeReader({
      facts: { mergedAt: "2026-07-26T00:00:00Z", state: "MERGED" },
    });

    expect(
      (
        await readSnapshot({
          allowDraft: false,
          context: context(5),
          pendingHistory: "include",
          reader,
        })
      ).kind,
    ).toBe("merged");
    expect(reader.calls).toEqual(["pullRequest"]);
  });
});

it("scans stacks tier-major so an upstack conflict outranks frontier CI", async () => {
  const frontier = await readSnapshot({
    allowDraft: false,
    context: context(10),
    pendingHistory: "omit",
    reader: fakeReader({
      commitRollups: [{ oid: "head", state: "FAILURE" }],
      fastPath: { checks: [failedCheck()], kind: "checks" },
    }),
  });

  const upstack = await readSnapshot({
    allowDraft: false,
    context: context(11),
    pendingHistory: "omit",
    reader: fakeReader({ facts: { mergeable: "CONFLICTING" } }),
  });

  const decision = selectTierMajorStackDecision([frontier, upstack]);
  expect(decision).toMatchObject({
    blocker: { kind: "merge-conflicts", pr: { number: 11 } },
    kind: "blocker",
  });
});

it("attributes a stack wait to the PR whose checks are pending, not the bottom", async () => {
  const readyBottom = await readSnapshot({
    allowDraft: false,
    context: context(20),
    pendingHistory: "omit",
    reader: fakeReader(),
  });

  const pendingUpstack = await readSnapshot({
    allowDraft: false,
    context: context(21),
    pendingHistory: "omit",
    reader: fakeReader({
      fastPath: { checks: [pendingCheck("upstack-build")], kind: "checks" },
    }),
  });

  const decision = selectTierMajorStackDecision([readyBottom, pendingUpstack]);
  expect(decision).toMatchObject({
    frontier: { number: 21 },
    kind: "waiting",
    pending: [{ name: "upstack-build" }],
  });
});

it("waits on a draft while checks are pending, then reports the draft gate", async () => {
  const pending = await readSnapshot({
    allowDraft: false,
    context: context(12),
    pendingHistory: "omit",
    reader: fakeReader({
      facts: { isDraft: true },
      fastPath: { checks: [pendingCheck()], kind: "checks" },
    }),
  });

  expect(classifyPr(pending).kind).toBe("waiting");

  const settled = await readSnapshot({
    allowDraft: false,
    context: context(12),
    pendingHistory: "omit",
    reader: fakeReader({ facts: { isDraft: true } }),
  });

  expect(classifyPr(settled)).toMatchObject({
    blocker: { kind: "merge-gate", reason: "draft-pr" },
    kind: "blocker",
  });
});

async function openSnapshot(pr: PrContext) {
  return readSnapshot({
    allowDraft: false,
    context: pr,
    pendingHistory: "omit",
    reader: fakeReader(),
  });
}

describe("queued-stack cadence", () => {
  it("drops a sweep head only after its snapshot succeeds", async () => {
    const queue = [context(20), context(21), context(22)] satisfies NonEmpty<PrContext>;

    let state = createQueueState(queue, 0);
    const first = await openSnapshot(queue[0]);
    state = applyQueueSnapshot(state, first, 0, options).state;
    expect(state.work).toMatchObject({
      kind: "whole-stack-sweep",
      remaining: [{ number: 21 }, { number: 22 }],
    });
    const second = await openSnapshot(queue[1]);
    state = applyQueueSnapshot(state, second, 60, options).state;
    expect(state.work).toMatchObject({
      kind: "whole-stack-sweep",
      remaining: [{ number: 22 }],
    });
  });

  it("resumes the sweep at the PR whose read failed", async () => {
    const middle = context(21);
    const base = fakeReader();
    let failNext = true;
    const timeline: Array<string> = [];

    const reader = {
      ...base,
      async pullRequest(pr: PrContext) {
        if (pr.number === middle.number && failNext) {
          failNext = false;
          timeline.push(`fail:${pr.number}`);
          throw new WatcherQueryError({
            code: 1,
            detail: "rate limited",
            kind: "command-exit",
            retryable: true,
          });
        }

        timeline.push(`read:${pr.number}`);

        return base.pullRequest(pr);
      },
    } satisfies GitHubReader;

    let now = 0;
    let sleeps = 0;

    const running = runQueued({
      contexts: [context(20), middle, context(22)],
      dependencies: {
        clock: {
          now: () => now,
          observedAt: () => "2026-07-26T00:00:00.000Z",
          async sleep(seconds) {
            timeline.push("sleep");
            now += seconds;
            sleeps += 1;

            if (sleeps === 2) {
              throw new Error("stop after resume proof");
            }
          },
        },
        emit(verdict) {
          timeline.push(`emit:${verdict.kind}`);
        },
        reader,
      },
      options,
    });

    expect(running).rejects.toThrow("stop after resume proof");
    expect(timeline).toEqual([
      "emit:QUEUE",
      "read:20",
      "fail:21",
      "emit:RETRY",
      "sleep",
      "read:21",
      "read:22",
      "emit:STATUS",
      "emit:WAITING",
      "sleep",
    ]);
  });

  it("emits a completed sweep only after its final successful snapshot", async () => {
    const queue = [context(30), context(31)] satisfies NonEmpty<PrContext>;
    let state = createQueueState(queue, 0);

    const first = applyQueueSnapshot(state, await openSnapshot(queue[0]), 0, options);

    expect(first.completedSweepRows).toBeNull();
    state = first.state;

    const second = applyQueueSnapshot(state, await openSnapshot(queue[1]), 5, options);

    expect(second.completedSweepRows?.map((row) => Number(row.context.number))).toEqual([30, 31]);
    expect(second.state.nextSweepAt).toBe(305);
  });

  it("ADVANCE continues directly to the new frontier without sleeping", async () => {
    const one = context(40);
    const two = context(41);
    const base = fakeReader();
    const reads = new Map<number, number>();
    const timeline: Array<string> = [];

    const reader = {
      ...base,
      async pullRequest(pr: PrContext) {
        timeline.push(`read:${pr.number}`);
        const facts = await base.pullRequest(pr);
        const count = (reads.get(pr.number) ?? 0) + 1;
        reads.set(pr.number, count);

        return pr.number === one.number && count > 1
          ? {
              ...facts,
              mergedAt: "2026-07-26T00:00:00Z",
              state: "MERGED" as const,
            }
          : facts;
      },
    } satisfies GitHubReader;

    let now = 0;
    let sleeps = 0;
    const emitted: Array<ProgressVerdict> = [];

    const running = runQueued({
      contexts: [one, two],
      dependencies: {
        clock: {
          now: () => now,
          observedAt: () => "2026-07-26T00:00:00.000Z",
          async sleep(seconds) {
            timeline.push("sleep");
            now += seconds;
            sleeps += 1;

            if (sleeps === 2) {
              throw new Error("stop after advance proof");
            }
          },
        },
        emit(verdict) {
          emitted.push(verdict);
          timeline.push(`emit:${verdict.kind}`);
        },
        reader,
      },
      options,
    });

    expect(running).rejects.toThrow("stop after advance proof");
    expect(emitted.some((event) => event.kind === "ADVANCE")).toBe(true);
    const firstSleep = timeline.indexOf("sleep");
    expect(timeline.slice(firstSleep, firstSleep + 5)).toEqual([
      "sleep",
      "read:40",
      "emit:ADVANCE",
      "read:41",
      "emit:WAITING",
    ]);
  });

  it("deduplicates identical waits and schedules the next due sweep", async () => {
    const queue = [context(50)] satisfies NonEmpty<PrContext>;
    let state = createQueueState(queue, 0);
    state = applyQueueSnapshot(state, await openSnapshot(queue[0]), 0, options).state;
    const first = evaluateQueue(state, 0, options);
    expect(first.kind).toBe("waiting");

    if (first.kind !== "waiting") {
      throw new Error("expected waiting");
    }

    expect(first.emit).toBe(true);
    const second = evaluateQueue(first.state, 10, options);
    expect(second.kind).toBe("waiting");

    if (second.kind !== "waiting") {
      throw new Error("expected waiting");
    }

    expect(second.emit).toBe(false);
    expect(planQueue(second.state, 300).work?.kind).toBe("whole-stack-sweep");
  });
});

it("uses the specified retry floor and cap", () => {
  expect(queryBackoffSeconds(1, 1)).toBe(60);
  expect(queryBackoffSeconds(1, 2)).toBe(120);
  expect(queryBackoffSeconds(60, 4)).toBe(300);
});

describe("polling deadline sleeps", () => {
  for (const mode of ["single", "queued-stack", "query-retry"] as const) {
    it(`caps ${mode} sleeps at the configured deadline`, async () => {
      let now = 0;
      const sleeps: Array<number> = [];
      const pending = fakeReader({ fastPath: { checks: [pendingCheck()], kind: "checks" } });

      const reader =
        mode === "query-retry"
          ? {
              ...pending,
              async pullRequest(): Promise<PullRequestFacts> {
                throw new WatcherQueryError({
                  code: 1,
                  detail: "temporary failure",
                  kind: "command-exit",
                  retryable: true,
                });
              },
            }
          : pending;

      const dependencies = {
        clock: {
          now: () => now,
          observedAt: () => "2026-07-26T00:00:00.000Z",
          async sleep(seconds: number) {
            sleeps.push(seconds);
            now += seconds;
          },
        },
        emit() {},
        reader,
      };

      const polling = { ...options, interval: 60, timeout: 5 };

      const result =
        mode === "queued-stack"
          ? await runQueued({ contexts: [context(1)], dependencies, options: polling })
          : await runSimple({
              contexts: [context(1)],
              dependencies,
              mode: "single",
              options: polling,
              statusOnly: false,
            });

      expect(result.kind).toBe("TIMEOUT");
      expect(sleeps).toEqual([5]);
      expect(now).toBe(5);
    });
  }

  it("preserves the polling interval when the deadline is disabled", async () => {
    let now = 0;
    let reads = 0;
    const sleeps: Array<number> = [];
    const pending = fakeReader({ fastPath: { checks: [pendingCheck()], kind: "checks" } });
    const passed = fakeReader({ fastPath: { checks: [passingCheck()], kind: "checks" } });

    const result = await runSimple({
      contexts: [context(1)],
      dependencies: {
        clock: {
          now: () => now,
          observedAt: () => "2026-07-26T00:00:00.000Z",
          async sleep(seconds) {
            sleeps.push(seconds);
            now += seconds;
          },
        },
        emit() {},
        reader: {
          ...pending,
          async checksFastPath(pr) {
            reads += 1;

            return reads === 1 ? pending.checksFastPath(pr) : passed.checksFastPath(pr);
          },
        },
      },
      mode: "single",
      options: { ...options, interval: 60, timeout: 0 },
      statusOnly: false,
    });

    expect(result.kind).toBe("READY");
    expect(sleeps).toEqual([60]);
  });
});
