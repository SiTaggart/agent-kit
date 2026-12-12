import { describe, expect, it } from "bun:test";
import { main, parseArgs } from "./cli.ts";
import { fakeReader, passingCheck } from "./fakes.test-helper.ts";
import { renderJson, renderPretty } from "./render.ts";
import type { GitHubReader, WatcherVerdict } from "./types.ts";
import { parsePrNumber } from "./types.ts";

const silentIo = { stderr: () => {}, stdout: () => {} };

function testRuntime(reader: GitHubReader) {
  const stdout: Array<string> = [];
  const stderr: Array<string> = [];

  return {
    runtime: {
      clock: {
        now: () => 0,
        observedAt: () => "2026-07-26T00:00:00.000Z",
        async sleep() {
          throw new Error("test unexpectedly slept");
        },
      },
      reader,
      stderr: (value: string) => stderr.push(value),
      stdout: (value: string) => stdout.push(value),
    },
    stderr,
    stdout,
  };
}

describe("parseArgs", () => {
  it("uses the specified defaults", () => {
    expect(parseArgs([], silentIo)).toMatchObject({
      mode: "single",
      owner: null,
      polling: {
        allowDraft: false,
        interval: 60,
        maxQueryErrors: 5,
        sweepInterval: 300,
        timeout: 0,
      },
      pr: null,
      pretty: false,
      repo: null,
      stackPrs: [],
      statusOnly: false,
    });
  });

  it("parses a frozen queued stack bottom-to-top", () => {
    const parsed = parseArgs(
      [
        "--queued-stack",
        "--stack-prs",
        "#10, 11,#12",
        "--interval",
        "2.5",
        "--sweep-interval",
        "30",
        "--timeout",
        "0",
        "--max-query-errors",
        "3",
        "--allow-draft",
        "--pretty",
      ],
      silentIo,
    );

    expect(parsed.mode).toBe("queued-stack");
    expect(parsed.stackPrs.map(Number)).toEqual([10, 11, 12]);
    expect(parsed.polling).toEqual({
      allowDraft: true,
      interval: 2.5,
      maxQueryErrors: 3,
      sweepInterval: 30,
      timeout: 0,
    });
    expect(parsed.pretty).toBe(true);
  });

  it("rejects every invalid mode and numeric shape as usage", async () => {
    const invalid = [
      ["--unknown"],
      ["--interval", "0"],
      ["--sweep-interval", "-1"],
      ["--timeout", "-1"],
      ["--max-query-errors", "1.5"],
      ["--stack", "--queued-stack"],
      ["--stack-prs", "1,2"],
      ["--queued-stack", "--stack-prs", "1,1"],
    ];

    for (const argv of invalid) {
      const harness = testRuntime(fakeReader());
      expect(await main(argv, harness.runtime)).toBe(64);
      expect(harness.stdout).toEqual([]);
      expect(harness.stderr.join("")).toContain("error:");
    }
  });
});

describe("rendering", () => {
  const context = {
    number: parsePrNumber(1),
    owner: "owner",
    repo: "repo",
  };

  const status = {
    exitCode: 0,
    kind: "STATUS",
    mode: "single",
    observedAt: "2026-07-26T00:00:00.000Z",
    reason: "status-only",
    rows: [
      {
        context,
        facts: {
          baseRefName: "main",
          context,
          headRefName: "feature",
          headRefOid: "head",
          isDraft: false,
          mergeable: "MERGEABLE",
          mergedAt: "now",
          mergeStateStatus: "CLEAN",
          reviewDecision: "APPROVED",
          state: "MERGED",
        },
        kind: "merged",
      },
    ],
    schemaVersion: 1,
    sequence: 1,
    terminal: true,
  } satisfies WatcherVerdict;

  it("emits compact valid JSON by default", () => {
    const rendered = renderJson(status);
    expect(rendered.endsWith("\n")).toBe(true);
    expect(JSON.parse(rendered)).toEqual(status);
  });

  it("renders the Markdown table from the same verdict only", () => {
    const rendered = renderPretty(status);
    expect(rendered).toContain("| PR | CI | Review | Merge |");
    expect(rendered).toContain(
      "| [#1](https://github.com/owner/repo/pull/1) | \u2014 | \u2014 | ✅ merged |",
    );
  });
});

describe("main", () => {
  it("returns EX_USAGE 64 and writes usage errors only to stderr", async () => {
    const harness = testRuntime(fakeReader());
    expect(await main(["--interval", "0"], harness.runtime)).toBe(64);
    expect(harness.stdout).toEqual([]);
    expect(harness.stderr.join("")).toContain(
      "option '--interval <seconds>' argument '0' is invalid",
    );
  });

  it("bypasses the queue machine for queued-stack status-only", async () => {
    const reader = fakeReader();
    const harness = testRuntime(reader);

    const code = await main(
      ["--owner", "owner", "--repo", "repo", "--queued-stack", "--stack-prs", "1", "--status-only"],
      harness.runtime,
    );

    expect(code).toBe(0);
    expect(harness.stdout).toHaveLength(1);
    const verdict: unknown = JSON.parse(harness.stdout[0]);
    expect(verdict).toMatchObject({
      exitCode: 0,
      kind: "STATUS",
      mode: "queued-stack",
      terminal: true,
    });
    expect(harness.stdout[0]).not.toContain('"kind":"QUEUE"');
  });

  it("returns exit 4 for a hidden GitHub-side CI refusal", async () => {
    const reader = fakeReader({
      commitRollups: [{ oid: "head", state: "FAILURE" }],
      facts: { mergeStateStatus: "BLOCKED" },
      fastPath: { checks: [passingCheck()], kind: "checks" },
    });

    const harness = testRuntime(reader);

    const code = await main(["--owner", "owner", "--repo", "repo", "--pr", "1"], harness.runtime);

    expect(code).toBe(4);
    expect(harness.stdout).toHaveLength(1);
    expect(JSON.parse(harness.stdout[0])).toMatchObject({
      blocker: {
        ci: { kind: "ci-github-rejected" },
        kind: "failing-checks",
      },
      exitCode: 4,
      kind: "BLOCKER",
    });
  });

  it("shows help without touching the reader", async () => {
    const reader = fakeReader();
    const harness = testRuntime(reader);
    expect(await main(["--help"], harness.runtime)).toBe(0);
    expect(harness.stdout.join("")).toContain("JSON (NDJSON while polling)");
    expect(reader.calls).toEqual([]);
  });
});
