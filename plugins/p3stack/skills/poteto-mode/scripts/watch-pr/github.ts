import { spawn } from "node:child_process";
import {
  isBoolean,
  isJson,
  isJsonArray,
  isJsonObject,
  isString,
  type Json,
  type JsonObject,
} from "./json.ts";
import type {
  Check,
  CheckRead,
  ChecksFastPath,
  CommitRollup,
  GitHubReader,
  MergeStateStatus,
  NonEmpty,
  OpenPullRequest,
  PrContext,
  PrNumber,
  PullRequestFacts,
  QueryFailure,
  RawReviewThread,
  Repository,
  ReviewComment,
  ReviewDecision,
  ReviewThread,
  ReviewThreadPage,
  RollupPage,
} from "./types.ts";
import { nonEmpty, parsePrNumber } from "./types.ts";

export const REVIEW_THREADS_QUERY =
  "\nquery ReviewThreads($owner: String!, $repo: String!, $pr: Int!, $after: String) {\n  repository(owner: $owner, name: $repo) {\n    pullRequest(number: $pr) {\n      reviewThreads(first: 100, after: $after) {\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n        nodes {\n          id\n          isResolved\n          comments(first: 10) {\n            nodes {\n              body\n              createdAt\n              path\n              line\n              author { login }\n            }\n          }\n        }\n      }\n    }\n  }\n}\n";

export const PR_COMMIT_STATUS_QUERY =
  "\nquery PrCommitStatuses($owner: String!, $repo: String!, $pr: Int!) {\n  repository(owner: $owner, name: $repo) {\n    pullRequest(number: $pr) {\n      commits(last: 50) {\n        nodes {\n          commit {\n            oid\n            statusCheckRollup {\n              state\n            }\n          }\n        }\n      }\n    }\n  }\n}\n";

export const PR_CHECK_ROLLUP_QUERY =
  "\nquery PrCheckRollup($owner: String!, $repo: String!, $pr: Int!, $after: String) {\n  repository(owner: $owner, name: $repo) {\n    pullRequest(number: $pr) {\n      commits(last: 1) {\n        nodes {\n          commit {\n            statusCheckRollup {\n              contexts(first: 100, after: $after) {\n                pageInfo {\n                  hasNextPage\n                  endCursor\n                }\n                nodes {\n                  __typename\n                  ... on CheckRun {\n                    name\n                    status\n                    conclusion\n                    detailsUrl\n                  }\n                  ... on StatusContext {\n                    context\n                    state\n                    targetUrl\n                  }\n                }\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n}\n";

interface CommandResult {
  readonly code: number;
  readonly stderr: string;
  readonly stdout: string;
}

export class WatcherQueryError extends Error {
  readonly failure: QueryFailure;
  constructor(failure: QueryFailure) {
    super(failure.detail);
    this.name = "WatcherQueryError";
    this.failure = failure;
  }
}

export class ChecksUnavailable extends WatcherQueryError {
  constructor(detail: string) {
    super({ detail, kind: "checks-unavailable", retryable: true });
    this.name = "ChecksUnavailable";
  }
}

const firstLine = (value: string): string => value.trim().split(/\r?\n/, 1)[0]?.slice(0, 240) ?? "";

function run(argv: readonly [string, ...Array<string>]): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(argv[0], argv.slice(1), {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? -1, stderr, stdout }));
  });
}

function parseJson(text: string, label: string): Json {
  try {
    const parsed = JSON.parse(text);

    if (!isJson(parsed)) {
      throw new WatcherQueryError({
        detail: `${label}: response was not JSON`,
        kind: "json-parse",
        retryable: true,
      });
    }

    return parsed;
  } catch (error) {
    if (error instanceof WatcherQueryError) {
      throw error;
    }

    const message = error instanceof Error ? error.message : String(error);

    throw new WatcherQueryError({
      detail: `${label}: ${message}`,
      kind: "json-parse",
      retryable: true,
    });
  }
}

async function runJson(argv: readonly [string, ...Array<string>]): Promise<Json> {
  const result = await run(argv);

  if (result.code !== 0) {
    throw new WatcherQueryError({
      code: result.code,
      detail: firstLine(result.stderr) || `${argv.join(" ")} exited ${result.code}`,
      kind: "command-exit",
      retryable: true,
    });
  }

  return parseJson(result.stdout, argv.join(" "));
}

function raw(value: Json): string {
  return JSON.stringify(value);
}

function missing(path: string, value?: Json): never {
  if (value === undefined) {
    throw new WatcherQueryError({
      detail: `missing ${path}`,
      kind: "missing-key",
      retryable: true,
    });
  }

  throw new WatcherQueryError({
    detail: `invalid ${path}: ${raw(value)}`,
    kind: "missing-key",
    rawValue: raw(value),
    retryable: true,
  });
}

function record(value: Json | undefined, path: string): JsonObject {
  if (value === undefined || !isJsonObject(value)) {
    missing(path, value);
  }

  return value;
}

function list(value: Json | undefined, path: string): ReadonlyArray<Json> {
  if (value === undefined || !isJsonArray(value)) {
    missing(path, value);
  }

  return value;
}

function at(value: Json, path: ReadonlyArray<string>): Json {
  let current = value;

  for (const key of path) {
    const object = record(current, path.join("."));

    if (!Object.hasOwn(object, key)) {
      missing(path.join("."));
    }

    current = object[key];
  }

  return current;
}

function string(value: Json | undefined, path: string): string {
  if (value === undefined || !isString(value)) {
    missing(path, value);
  }

  return value;
}

const optionalString = (value: Json | undefined, path: string): string | null =>
  value === null ? null : string(value, path);

function stringOrEmpty(value: Json | undefined): string {
  return value !== undefined && isString(value) ? value : "";
}

function enumValue<const V extends ReadonlyArray<string>>(
  value: Json | undefined,
  values: V,
  path: string,
): V[number] {
  if (value !== undefined && isString(value)) {
    for (const candidate of values) {
      if (candidate === value) {
        return candidate;
      }
    }
  }

  return missing(path, value);
}

const nullableEnum = <const V extends ReadonlyArray<string>>(
  value: Json | undefined,
  values: V,
  path: string,
): V[number] | null => (value === null ? null : enumValue(value, values, path));

const MERGE_STATES = [
  "BEHIND",
  "BLOCKED",
  "CLEAN",
  "CONFLICTING",
  "DIRTY",
  "DRAFT",
  "HAS_HOOKS",
  "UNKNOWN",
  "UNSTABLE",
] as const satisfies ReadonlyArray<MergeStateStatus>;

const ROLLUP_STATES = ["ERROR", "EXPECTED", "FAILURE", "PENDING", "SUCCESS"] as const;

const REVIEW_DECISIONS = ["APPROVED", "CHANGES_REQUESTED", "REVIEW_REQUIRED"] as const;

// `gh pr view` reports no review decision as "", not null. Only this field does
// it, so the normalization stays here rather than in nullableEnum, where it
// would stop a genuinely unexpected rollup state from failing closed.
const reviewDecision = (value: Json | undefined): ReviewDecision =>
  nullableEnum(value === "" ? null : value, REVIEW_DECISIONS, "pull request.reviewDecision");

function parseRemote(value: string): Repository | null {
  let normalized = value.trim();

  if (normalized.startsWith("git@github.com:")) {
    normalized = `https://github.com/${normalized.slice(15)}`;
  }

  if (normalized.startsWith("ssh://git@github.com/")) {
    normalized = `https://github.com/${normalized.slice(21)}`;
  }

  try {
    const url = new URL(normalized);

    const parts = url.pathname
      .replace(/\.git$/, "")
      .split("/")
      .filter(Boolean);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      url.port ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      parts.length !== 2
    ) {
      return null;
    }

    return { owner: parts[0], repo: parts[1] };
  } catch {
    return null;
  }
}

function parsePrUrl(value: string): PrContext {
  try {
    const url = new URL(value);
    const parts = url.pathname.split("/").filter(Boolean);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      url.port ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      parts.length !== 4 ||
      parts[2] !== "pull"
    ) {
      throw new Error("not a canonical GitHub pull URL");
    }

    return {
      number: parsePrNumber(Number(parts[3])),
      owner: parts[0],
      repo: parts[1],
    };
  } catch (error) {
    throw new WatcherQueryError({
      detail: `could not infer owner/repo from PR URL: ${value} (${error instanceof Error ? error.message : String(error)})`,
      kind: "invalid-context-url",
      rawValue: value,
      retryable: false,
    });
  }
}

function checkDetails(value: JsonObject, nameKey: string) {
  const link = stringOrEmpty(value.link);

  return {
    description: stringOrEmpty(value.description),
    link: link.length > 0 ? link : stringOrEmpty(value.detailsUrl),
    name: string(value[nameKey], nameKey),
    workflow: stringOrEmpty(value.workflow),
  };
}

export function parseFastCheck(value: Json): Check {
  const object = record(value, "check");
  const details = checkDetails(object, "name");
  const state = string(object.state, "check.state").toUpperCase();
  const bucket = string(object.bucket, "check.bucket");

  if (state === "ACTION_REQUIRED") {
    return gateOr("failed", details, state);
  }

  if (bucket === "fail" || ["FAILURE", "ERROR"].includes(state)) {
    return { ...details, kind: "failed", reportedState: state };
  }

  if (bucket === "pending") {
    return gateOr("pending", details, state);
  }

  if (bucket === "pass") {
    return { ...details, kind: "passed", reportedState: state };
  }

  if (bucket === "skipping") {
    return { ...details, kind: "skipped", reportedState: state };
  }

  return { ...details, kind: "failed", reportedState: state };
}

// Every read path classifies the owner-approval gate here, so the rule has one
// home. A gate that is pending or waits on an owner approval must not count as
// pending or failed, or the watcher waits on a human.
function gateOr(
  kind: "pending" | "failed",
  details: {
    readonly description: string;
    readonly link: string;
    readonly name: string;
    readonly workflow: string;
  },
  reportedState: string,
): Check {
  return details.name === "Code Review Gate"
    ? {
        ...details,
        kind: "code-review-gate",
        name: "Code Review Gate",
        reportedState,
      }
    : { ...details, kind, reportedState };
}

export function mapRollupNode(value: Json): Check | null {
  const object = record(value, "rollup node");
  const typename = object.__typename;

  if (typename !== "CheckRun" && typename !== "StatusContext") {
    return null;
  }

  const details = checkDetails(object, typename === "CheckRun" ? "name" : "context");

  const targetUrl = stringOrEmpty(object.targetUrl);
  const link = targetUrl.length > 0 ? targetUrl : details.link;

  if (typename === "CheckRun") {
    const status = stringOrEmpty(object.status).toUpperCase();
    const conclusion = stringOrEmpty(object.conclusion).toUpperCase();

    if (status !== "COMPLETED") {
      return gateOr("pending", { ...details, link }, "PENDING");
    }

    if (conclusion === "SUCCESS") {
      return { ...details, kind: "passed", link, reportedState: "SUCCESS" };
    }

    if (conclusion === "NEUTRAL" || conclusion === "SKIPPED") {
      return { ...details, kind: "skipped", link, reportedState: conclusion };
    }

    if (conclusion === "ACTION_REQUIRED") {
      return gateOr("failed", { ...details, link }, conclusion);
    }

    return { ...details, kind: "failed", link, reportedState: "FAILURE" };
  }

  const state = stringOrEmpty(object.state).toUpperCase();

  if (state === "PENDING" || state === "EXPECTED") {
    return gateOr("pending", { ...details, link }, "PENDING");
  }

  return state === "SUCCESS"
    ? { ...details, kind: "passed", link, reportedState: state }
    : { ...details, kind: "failed", link, reportedState: state || "FAILURE" };
}

function parseComment(value: Json): ReviewComment {
  const object = record(value, "review comment");

  const author = object.author === null ? null : record(object.author, "review comment.author");

  return {
    authorLogin:
      author === null ? null : optionalString(author.login, "review comment.author.login"),
    body: string(object.body, "review comment.body"),
    createdAt: string(object.createdAt, "review comment.createdAt"),
    line:
      object.line === null
        ? null
        : Number.isInteger(object.line)
          ? Number(object.line)
          : missing("review comment.line", object.line),
    path: optionalString(object.path, "review comment.path"),
  };
}

function isBugbot(comment: ReviewComment | null): boolean {
  if (comment === null) {
    return false;
  }

  const author = (comment.authorLogin ?? "").toLowerCase();
  const body = comment.body.toLowerCase();

  return (
    author.includes("bugbot") ||
    (author === "cursor" &&
      [
        "bugbot",
        "cursor_automation_id",
        "agentic security review",
        "description start",
        "severity",
      ].some((token) => body.includes(token)))
  );
}

function passKey(comment: ReviewComment | null): string | null {
  if (comment === null) {
    return null;
  }

  for (const pattern of [
    /RUN_ID:\s*([a-zA-Z0-9_.:-]+)/,
    /CURSOR_AUTOMATION_ID:\s*([a-zA-Z0-9_.:-]+)/,
  ]) {
    const match = pattern.exec(comment.body);

    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

export function parseReviewThreadPage(value: Json): ReviewThreadPage {
  const reviewThreads = record(
    at(value, ["data", "repository", "pullRequest", "reviewThreads"]),
    "reviewThreads",
  );

  const nodes = list(reviewThreads.nodes, "reviewThreads.nodes");
  const threads: Array<RawReviewThread> = [];

  for (const node of nodes) {
    const thread = record(node, "review thread");

    if (!isBoolean(thread.isResolved)) {
      missing("review thread.isResolved", thread.isResolved);
    }

    const comments = list(at(thread, ["comments", "nodes"]), "review thread.comments.nodes");

    threads.push({
      firstComment: comments.length === 0 ? null : parseComment(comments[0]),
      id: string(thread.id, "review thread.id"),
      resolved: thread.isResolved,
    });
  }

  const page = record(reviewThreads.pageInfo, "reviewThreads.pageInfo");

  if (!isBoolean(page.hasNextPage)) {
    missing("reviewThreads.pageInfo.hasNextPage", page.hasNextPage);
  }

  const cursor = optionalString(page.endCursor, "reviewThreads.pageInfo.endCursor");

  return { endCursor: page.hasNextPage && cursor ? cursor : null, threads };
}

export function buildReviewThreads(
  threads: ReadonlyArray<RawReviewThread>,
): ReadonlyArray<ReviewThread> {
  const keys = new Set<string>();
  let keyless = false;

  for (const thread of threads) {
    if (!isBugbot(thread.firstComment)) {
      continue;
    }

    const key = passKey(thread.firstComment);

    if (key === null) {
      keyless = true;
    } else {
      keys.add(key);
    }
  }

  const passes = keys.size > 0 ? keys.size : keyless ? 1 : 0;

  return threads.flatMap((thread) =>
    thread.resolved
      ? []
      : [
          {
            bugbotReviewPasses: passes,
            firstComment: thread.firstComment,
            id: thread.id,
            isBugbot: isBugbot(thread.firstComment),
          },
        ],
  );
}

export function parsePullRequest(value: Json, context: PrContext): PullRequestFacts {
  const object = record(value, "pull request");

  if (!isBoolean(object.isDraft)) {
    missing("pull request.isDraft", object.isDraft);
  }

  return {
    baseRefName: string(object.baseRefName, "pull request.baseRefName"),
    context,
    headRefName: string(object.headRefName, "pull request.headRefName"),
    headRefOid: optionalString(object.headRefOid, "pull request.headRefOid"),
    isDraft: object.isDraft,
    mergeable: enumValue(
      object.mergeable,
      ["MERGEABLE", "CONFLICTING", "UNKNOWN"] as const,
      "pull request.mergeable",
    ),
    mergedAt: optionalString(object.mergedAt, "pull request.mergedAt"),
    mergeStateStatus: enumValue(
      object.mergeStateStatus,
      MERGE_STATES,
      "pull request.mergeStateStatus",
    ),
    reviewDecision: reviewDecision(object.reviewDecision),
    state: enumValue(object.state, ["OPEN", "CLOSED", "MERGED"] as const, "pull request.state"),
  };
}

function graphqlArgs(query: string, context: PrContext): [string, ...Array<string>] {
  return [
    "gh",
    "api",
    "graphql",
    "-f",
    `query=${query}`,
    "-f",
    `owner=${context.owner}`,
    "-f",
    `repo=${context.repo}`,
    "-F",
    `pr=${context.number}`,
  ];
}

export class GhGitHubReader implements GitHubReader {
  async originRepo(): Promise<Repository | null> {
    const result = await run(["git", "remote", "get-url", "origin"]);

    return result.code === 0 ? parseRemote(result.stdout) : null;
  }
  async currentPr(pr: PrNumber | null): Promise<PrContext> {
    const argv: [string, ...Array<string>] = ["gh", "pr", "view"];

    if (pr !== null) {
      argv.push(String(pr));
    }

    argv.push("--json", "number,url");
    const object = record(await runJson(argv), "current PR");
    const parsed = parsePrUrl(string(object.url, "current PR.url"));

    return {
      ...parsed,
      number: pr ?? parsePrNumber(object.number, "current PR.number"),
    };
  }
  async pullRequest(context: PrContext): Promise<PullRequestFacts> {
    return parsePullRequest(
      await runJson([
        "gh",
        "pr",
        "view",
        String(context.number),
        "--repo",
        `${context.owner}/${context.repo}`,
        "--json",
        "mergeable,mergeStateStatus,reviewDecision,headRefOid,headRefName,baseRefName,state,mergedAt,isDraft",
      ]),
      context,
    );
  }
  async openPullRequests(repository: Repository): Promise<ReadonlyArray<OpenPullRequest>> {
    const value = await runJson([
      "gh",
      "pr",
      "list",
      "--repo",
      `${repository.owner}/${repository.repo}`,
      "--state",
      "open",
      "--limit",
      "300",
      "--json",
      "number,headRefName,baseRefName,isCrossRepository",
    ]);

    return list(value, "open PRs").map((item, index) => {
      const object = record(item, `open PRs[${index}]`);

      if (!isBoolean(object.isCrossRepository)) {
        missing(`open PRs[${index}].isCrossRepository`, object.isCrossRepository);
      }

      return {
        baseRefName: string(object.baseRefName, `open PRs[${index}].baseRefName`),
        headRefName: string(object.headRefName, `open PRs[${index}].headRefName`),
        isCrossRepository: object.isCrossRepository,
        number: parsePrNumber(object.number, `open PRs[${index}].number`),
      };
    });
  }
  async checksFastPath(context: PrContext): Promise<ChecksFastPath> {
    const result = await run([
      "gh",
      "pr",
      "checks",
      String(context.number),
      "--repo",
      `${context.owner}/${context.repo}`,
      "--json",
      "name,state,description,link,workflow,bucket",
    ]);

    if ([0, 1, 8].includes(result.code) && result.stdout.trim()) {
      try {
        const value = parseJson(result.stdout, "gh pr checks");

        if (Array.isArray(value)) {
          return { checks: value.map(parseFastCheck), kind: "checks" };
        }
      } catch (error) {
        if (!(error instanceof WatcherQueryError)) {
          throw error;
        }
      }
    }

    return { exitCode: result.code, kind: "unusable", stderr: result.stderr };
  }
  async checkRollupPage(context: PrContext, after: string | null): Promise<RollupPage> {
    const argv = graphqlArgs(PR_CHECK_ROLLUP_QUERY, context);

    if (after !== null) {
      argv.push("-f", `after=${after}`);
    }

    const value = await runJson(argv);

    const commits = list(
      at(value, ["data", "repository", "pullRequest", "commits", "nodes"]),
      "commits.nodes",
    );

    if (commits.length === 0) {
      return { checks: [], endCursor: null };
    }

    const lastCommit = commits.at(-1);

    if (lastCommit === undefined) {
      return { checks: [], endCursor: null };
    }

    const commit = record(at(lastCommit, ["commit"]), "commit");

    if (commit.statusCheckRollup === null) {
      return { checks: [], endCursor: null };
    }

    const contexts = record(at(commit, ["statusCheckRollup", "contexts"]), "contexts");

    const checks = list(contexts.nodes, "contexts.nodes").flatMap((node) => {
      const check = mapRollupNode(node);

      return check === null ? [] : [check];
    });

    const page = record(contexts.pageInfo, "contexts.pageInfo");

    if (!isBoolean(page.hasNextPage)) {
      missing("contexts.pageInfo.hasNextPage", page.hasNextPage);
    }

    const cursor = optionalString(page.endCursor, "contexts.pageInfo.endCursor");

    return { checks, endCursor: page.hasNextPage && cursor ? cursor : null };
  }
  async reviewThreadPage(context: PrContext, after: string | null): Promise<ReviewThreadPage> {
    const argv = graphqlArgs(REVIEW_THREADS_QUERY, context);

    if (after !== null) {
      argv.push("-f", `after=${after}`);
    }

    return parseReviewThreadPage(await runJson(argv));
  }
  async commitRollups(context: PrContext): Promise<ReadonlyArray<CommitRollup>> {
    const value = await runJson(graphqlArgs(PR_COMMIT_STATUS_QUERY, context));

    const commits = list(
      at(value, ["data", "repository", "pullRequest", "commits", "nodes"]),
      "commits.nodes",
    );

    return commits.map((item, index) => {
      const commit = record(at(item, ["commit"]), `commits[${index}].commit`);
      const rollup = commit.statusCheckRollup;

      return {
        oid: string(commit.oid, `commits[${index}].oid`),
        state:
          rollup === null
            ? null
            : nullableEnum(
                at(rollup, ["state"]),
                ROLLUP_STATES,
                `commits[${index}].statusCheckRollup.state`,
              ),
      };
    });
  }
}

export async function resolveChecks(reader: GitHubReader, context: PrContext): Promise<CheckRead> {
  const fast = await reader.checksFastPath(context);
  const direct = fast.kind === "checks" ? nonEmpty(fast.checks) : null;

  if (direct !== null) {
    return { checks: direct, source: "gh-pr-checks" };
  }

  const checks: Array<Check> = [];
  let after: string | null = null;

  do {
    const page = await reader.checkRollupPage(context, after);
    checks.push(...page.checks);
    after = page.endCursor;
  } while (after !== null);

  const fallback = nonEmpty(checks);

  if (fallback !== null) {
    return { checks: fallback, source: "graphql-rollup" };
  }

  const suffix =
    fast.kind === "unusable"
      ? `fast path exit=${fast.exitCode}; GraphQL rollup was empty${firstLine(fast.stderr) ? `; ${firstLine(fast.stderr)}` : ""}`
      : "fast path and GraphQL rollup were empty";

  throw new ChecksUnavailable(`could not read PR checks: ${suffix}`);
}

export async function resolveReviewThreads(
  reader: GitHubReader,
  context: PrContext,
): Promise<ReadonlyArray<ReviewThread>> {
  const threads: Array<RawReviewThread> = [];
  let after: string | null = null;

  do {
    const page = await reader.reviewThreadPage(context, after);
    threads.push(...page.threads);
    after = page.endCursor;
  } while (after !== null);

  return buildReviewThreads(threads);
}

export async function resolveContext(args: {
  readonly owner: string | null;
  readonly pr: PrNumber | null;
  readonly reader: GitHubReader;
  readonly repo: string | null;
}): Promise<PrContext> {
  if (args.pr !== null && args.owner !== null && args.repo !== null) {
    return { number: args.pr, owner: args.owner, repo: args.repo };
  }

  if (args.pr !== null) {
    const origin = await args.reader.originRepo();

    if (origin !== null) {
      return {
        number: args.pr,
        owner: args.owner ?? origin.owner,
        repo: args.repo ?? origin.repo,
      };
    }
  }

  const inferred = await args.reader.currentPr(args.pr);

  return {
    number: args.pr ?? inferred.number,
    owner: args.owner ?? inferred.owner,
    repo: args.repo ?? inferred.repo,
  };
}

export function orderStack(
  context: PrContext,
  open: ReadonlyArray<OpenPullRequest>,
): NonEmpty<PrContext> {
  const byNumber = new Map(open.map((pr) => [pr.number, pr]));

  // A base ref belongs to this repository. A fork head with the same name
  // cannot be its parent, even when that name is the default branch.
  const byHead = new Map(
    open.flatMap((pr) => (pr.isCrossRepository ? [] : [[pr.headRefName, pr] as const])),
  );

  const children = new Map<string, Array<OpenPullRequest>>();

  for (const pr of open) {
    children.set(pr.baseRefName, [...(children.get(pr.baseRefName) ?? []), pr]);
  }

  for (const values of children.values()) {
    values.sort((a, b) => a.number - b.number);
  }

  const start = byNumber.get(context.number);

  if (start === undefined) {
    return [context];
  }

  const down: Array<OpenPullRequest> = [];
  let current = start;

  while (byHead.has(current.baseRefName)) {
    const parent = byHead.get(current.baseRefName);

    if (parent === undefined) {
      break;
    }

    down.push(parent);
    current = parent;
  }

  const seen = new Set<PrNumber>([...down.map((pr) => pr.number), start.number]);

  const up: Array<OpenPullRequest> = [];

  const visit = (parent: OpenPullRequest): void => {
    if (parent.isCrossRepository) {
      return;
    }

    for (const child of children.get(parent.headRefName) ?? []) {
      if (seen.has(child.number)) {
        continue;
      }

      seen.add(child.number);
      up.push(child);
      visit(child);
    }
  };

  visit(start);

  return (
    nonEmpty(
      [...down.reverse(), start, ...up].map((pr) => ({
        ...context,
        number: pr.number,
      })),
    ) ?? [context]
  );
}

export async function discoverStack(
  reader: GitHubReader,
  context: PrContext,
): Promise<NonEmpty<PrContext>> {
  return orderStack(context, await reader.openPullRequests(context));
}
