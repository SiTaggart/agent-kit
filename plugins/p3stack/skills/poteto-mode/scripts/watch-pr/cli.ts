import { setTimeout as delay } from "node:timers/promises";
import { Command, CommanderError, InvalidArgumentError, Option } from "commander";
import { GhGitHubReader, WatcherQueryError, discoverStack, resolveContext } from "./github.ts";
import {
  runQueued,
  runSimple,
  statusQueryVerdict,
  verdictFactory,
  type WatchClock,
} from "./policy.ts";
import { renderJson, renderPretty } from "./render.ts";
import type {
  GitHubReader,
  NonEmpty,
  PollingOptions,
  PrContext,
  PrNumber,
  ProgressVerdict,
  WatchMode,
} from "./types.ts";
import { nonEmpty, parsePrNumber } from "./types.ts";

export interface CliOptions {
  readonly mode: WatchMode;
  readonly owner: string | null;
  readonly polling: PollingOptions;
  readonly pr: PrNumber | null;
  readonly pretty: boolean;
  readonly repo: string | null;
  readonly stackPrs: ReadonlyArray<PrNumber>;
  readonly statusOnly: boolean;
}

function positiveNumber(value: string): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new InvalidArgumentError("must be greater than zero");
  }

  return parsed;
}

function nonNegativeNumber(value: string): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new InvalidArgumentError("must be zero or greater");
  }

  return parsed;
}

function positiveInteger(value: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new InvalidArgumentError("must be a positive integer");
  }

  return parsed;
}

function prNumber(value: string): PrNumber {
  try {
    return parsePrNumber(Number(value.replace(/^#/, "")));
  } catch {
    throw new InvalidArgumentError("must be a positive integer");
  }
}

function stackPrList(value: string): NonEmpty<PrNumber> {
  const numbers = value.split(",").map((part) => prNumber(part.trim()));

  if (new Set(numbers).size !== numbers.length) {
    throw new InvalidArgumentError("contains a duplicate PR");
  }

  const parsed = nonEmpty(numbers);

  if (parsed === null) {
    throw new InvalidArgumentError("cannot be empty");
  }

  return parsed;
}

interface RawOptions {
  readonly allowDraft: boolean;
  readonly interval: number;
  readonly maxQueryErrors: number;
  readonly owner?: string;
  readonly pr?: PrNumber;
  readonly pretty: boolean;
  readonly queuedStack: boolean;
  readonly repo?: string;
  readonly stack: boolean;
  readonly stackPrs?: NonEmpty<PrNumber>;
  readonly statusOnly: boolean;
  readonly sweepInterval: number;
  readonly timeout: number;
}

export function parseArgs(
  argv: ReadonlyArray<string>,
  io: Pick<CliRuntime, "stdout" | "stderr">,
): CliOptions {
  const program = new Command("watch-pr")
    .description(
      "Watch one pull request, a connected stack, or an immutable queued stack.\nJSON (NDJSON while polling) is the default; --pretty renders human text.",
    )
    .configureOutput({ writeErr: io.stderr, writeOut: io.stdout })
    .exitOverride()
    .option("--owner <owner>", "GitHub repository owner")
    .option("--repo <repo>", "GitHub repository name")
    .option("--pr <number>", "pull request number", prNumber)
    .addOption(
      new Option("--stack", "watch the connected open stack")
        .default(false)
        .conflicts("queuedStack"),
    )
    .option("--queued-stack", "watch the captured stack until all PRs merge", false)
    .option("--stack-prs <n,...>", "frozen bottom-to-top queue (queued mode only)", stackPrList)
    .option("--interval <seconds>", "poll interval", positiveNumber, 60)
    .option("--sweep-interval <seconds>", "whole-stack sweep interval", positiveNumber, 300)
    .option("--timeout <seconds>", "deadline; 0 disables it", nonNegativeNumber, 0)
    .option("--max-query-errors <count>", "consecutive query-error budget", positiveInteger, 5)
    .option("--status-only", "print one status table and exit 0", false)
    .option("--allow-draft", "do not treat a draft as a merge gate", false)
    .option("--pretty", "render human text instead of JSON", false);

  program.parse(argv, { from: "user" });
  const raw = program.opts<RawOptions>();

  if (raw.stackPrs !== undefined && !raw.queuedStack) {
    program.error("error: --stack-prs requires --queued-stack");
  }

  return {
    mode: raw.queuedStack ? "queued-stack" : raw.stack ? "stack" : "single",
    owner: raw.owner ?? null,
    polling: {
      allowDraft: raw.allowDraft,
      interval: raw.interval,
      maxQueryErrors: raw.maxQueryErrors,
      sweepInterval: raw.sweepInterval,
      timeout: raw.timeout,
    },
    pr: raw.pr ?? null,
    pretty: raw.pretty,
    repo: raw.repo ?? null,
    stackPrs: raw.stackPrs ?? [],
    statusOnly: raw.statusOnly,
  };
}

export interface CliRuntime {
  readonly clock: WatchClock;
  readonly reader: GitHubReader;
  readonly stderr: (value: string) => void;
  readonly stdout: (value: string) => void;
}

function realRuntime(): CliRuntime {
  return {
    clock: {
      now: () => performance.now() / 1000,
      observedAt: () => new Date().toISOString(),
      sleep: async (seconds) => {
        await delay(seconds * 1000);
      },
    },
    reader: new GhGitHubReader(),
    stderr: (value) => process.stderr.write(value),
    stdout: (value) => process.stdout.write(value),
  };
}

export async function main(
  argv: ReadonlyArray<string>,
  runtime: CliRuntime = realRuntime(),
): Promise<number> {
  let options: CliOptions;

  try {
    options = parseArgs(argv, runtime);
  } catch (error) {
    if (!(error instanceof CommanderError)) {
      throw error;
    }

    return error.exitCode === 0 ? 0 : 64;
  }

  const render = options.pretty ? renderPretty : renderJson;

  const emit = (verdict: ProgressVerdict): void => runtime.stdout(render(verdict));

  let contexts: NonEmpty<PrContext>;

  try {
    const seed = await resolveContext({
      owner: options.owner,
      pr: options.pr ?? options.stackPrs.at(0) ?? null,
      reader: runtime.reader,
      repo: options.repo,
    });

    contexts =
      nonEmpty(options.stackPrs.map((number) => ({ ...seed, number }))) ??
      (options.mode === "single" ? [seed] : await discoverStack(runtime.reader, seed));
  } catch (error) {
    if (!(error instanceof WatcherQueryError)) {
      throw error;
    }

    const verdict = statusQueryVerdict(
      verdictFactory(runtime.clock, options.mode),
      1,
      error.failure,
    );

    runtime.stdout(render(verdict));

    return verdict.exitCode;
  }

  const dependencies = { clock: runtime.clock, emit, reader: runtime.reader };

  const verdict =
    options.mode === "queued-stack" && !options.statusOnly
      ? await runQueued({ contexts, dependencies, options: options.polling })
      : await runSimple({
          contexts,
          dependencies,
          mode: options.mode,
          options: options.polling,
          statusOnly: options.statusOnly,
        });

  runtime.stdout(render(verdict));

  return verdict.exitCode;
}
