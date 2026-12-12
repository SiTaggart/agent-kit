#!/usr/bin/env bun
import path from "node:path";
import { inspectCommandIndex, validatePluginBundle } from "./validate";

type CliCommand = "validate" | "help";

interface CliOptions {
  command: CliCommand;
  root: string;
}

const COMMANDS: ReadonlyArray<CliCommand> = ["validate", "help"];

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));

  if (options.command === "help") {
    printHelp();

    return;
  }

  const [bundle, commands] = await Promise.all([
    validatePluginBundle(options.root),
    inspectCommandIndex(options.root),
  ]);

  const failures = [...bundle.failures, ...commands.failures];

  if (failures.length > 0) {
    for (const failure of failures) {
      process.stderr.write(`${failure.path}: ${failure.message}\n`);
    }

    process.exitCode = 1;

    return;
  }

  process.stdout.write("agent-kit marketplace plugins are valid\n");
}

export function parseCliArgs(args: ReadonlyArray<string>): CliOptions {
  return {
    command: parseCommand(args[0]),
    root: path.resolve(getFlagValue(args.slice(1), "--root") ?? process.cwd()),
  };
}

function parseCommand(value: string | undefined): CliCommand {
  if (!value) {
    return "help";
  }

  if (isCommand(value)) {
    return value;
  }

  throw new Error(`Unknown command: ${value}`);
}

function getFlagValue(args: ReadonlyArray<string>, flag: string): string | undefined {
  const index = args.indexOf(flag);

  return index >= 0 ? args[index + 1] : undefined;
}

function isCommand(value: string): value is CliCommand {
  return COMMANDS.some((command) => command === value);
}

function printHelp(): void {
  process.stdout.write(
    `${[
      "Usage: bun src/cli.ts validate [options]",
      "",
      "Options:",
      "  --root <path>   Marketplace repo root (defaults to cwd)",
      "",
      "validate   Check manifests, skills/, hook files, and slash commands.",
    ].join("\n")}\n`,
  );
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  }
}
