#!/usr/bin/env bun

import { createHash, randomUUID } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { mkdir, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";

const PROFILE_NAMES = ["scout", "builder", "reviewer"] as const;

const LEDGER_VERSION = 1;

type Json =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json };

type JsonObject = { readonly [key: string]: Json };

function isJson(value: unknown): value is Json {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "number" ||
    typeof value === "string"
  ) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.every((entry) => isJson(entry));
  }

  if (typeof value === "object") {
    return Object.values(value).every((entry) => isJson(entry));
  }

  return false;
}

function isString(value: Json): value is string {
  return typeof value === "string";
}

function isJsonObject(value: Json): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonField(object: JsonObject, key: string): Json | undefined {
  if (!Object.hasOwn(object, key)) {
    return undefined;
  }

  return object[key];
}

function asJsonObject(value: Json, label: string): JsonObject {
  if (!isJsonObject(value)) {
    throw new Error(`${label} must contain an object.`);
  }

  return value;
}

function isEnoent(cause: unknown): cause is { readonly code: string } {
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT";
}

export type ProfileName = (typeof PROFILE_NAMES)[number];

export type ProfileActionKind = "create" | "update" | "unchanged" | "conflict";

export interface InstallOptions {
  readonly assetsDir?: string;
  readonly codexHome: string;
}

export interface ProfileAction {
  readonly detail: string;
  readonly kind: ProfileActionKind;
  readonly name: ProfileName;
  readonly targetPath: string;
}

export interface StatusResult {
  readonly configIssues: ReadonlyArray<string>;
  readonly healthy: boolean;
  readonly profiles: ReadonlyArray<ProfileAction>;
}

interface Template {
  readonly checksum: string;
  readonly content: string;
  readonly name: ProfileName;
}

interface LedgerProfile {
  readonly checksum: string;
}

interface Ledger {
  readonly profiles: Partial<Record<ProfileName, LedgerProfile>>;
  readonly version: number;
}

interface InstallPaths {
  readonly agentsDir: string;
  readonly assetsDir: string;
  readonly configPath: string;
  readonly ledgerPath: string;
}

const desiredAgentConfig = {
  builder: {
    config_file: "./agents/builder.toml",
    description: "Bounded implementation agent for one accepted change with focused verification.",
  },
  reviewer: {
    config_file: "./agents/reviewer.toml",
    description:
      "Read-only independent reviewer for a supplied diff, acceptance criteria, and verification evidence.",
  },
  scout: {
    config_file: "./agents/scout.toml",
    description:
      "Read-only repository scout for bounded discovery, ownership mapping, and evidence gathering before implementation.",
  },
} as const;

function checksum(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function resolvePaths(options: InstallOptions): InstallPaths {
  const codexHome = path.resolve(options.codexHome);

  return {
    agentsDir: path.join(codexHome, "agents"),
    assetsDir: options.assetsDir
      ? path.resolve(options.assetsDir)
      : path.resolve(import.meta.dir, "../assets/agents"),
    configPath: path.join(codexHome, "config.toml"),
    ledgerPath: path.join(codexHome, "agent-kit", "managed-agents.json"),
  };
}

async function readOptional(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (isEnoent(error)) {
      return null;
    }

    throw error;
  }
}

async function atomicWrite(filePath: string, content: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });

  const temporaryPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${randomUUID()}.tmp`,
  );

  try {
    await writeFile(temporaryPath, content, { encoding: "utf8", mode: 0o600 });
    await rename(temporaryPath, filePath);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }
}

async function loadTemplates(assetsDir: string): Promise<ReadonlyArray<Template>> {
  return await Promise.all(
    PROFILE_NAMES.map(async (name) => {
      const assetPath = path.join(assetsDir, `${name}.toml`);
      const content = await readFile(assetPath, "utf8");
      const rawTemplate = Bun.TOML.parse(content);

      if (!isJson(rawTemplate)) {
        throw new Error(`${assetPath} must contain an object.`);
      }

      const parsed = asJsonObject(rawTemplate, assetPath);

      for (const key of [
        "model",
        "model_reasoning_effort",
        "developer_instructions",
        "sandbox_mode",
      ] as const) {
        const field = jsonField(parsed, key);

        if (field === undefined || !isString(field) || field.length === 0) {
          throw new Error(`${assetPath} must define a non-empty ${key}.`);
        }
      }

      return { checksum: checksum(content), content, name };
    }),
  );
}

async function readLedger(ledgerPath: string): Promise<Ledger> {
  const content = await readOptional(ledgerPath);

  if (content === null) {
    return { profiles: {}, version: LEDGER_VERSION };
  }

  const rawLedger = JSON.parse(content);

  if (!isJson(rawLedger)) {
    throw new Error(`Invalid Agent Kit profile ledger: ${ledgerPath}`);
  }

  const parsed = asJsonObject(rawLedger, ledgerPath);

  const profilesValue = jsonField(parsed, "profiles");

  if (
    parsed.version !== LEDGER_VERSION ||
    profilesValue === undefined ||
    !isJsonObject(profilesValue)
  ) {
    throw new Error(`Invalid Agent Kit profile ledger: ${ledgerPath}`);
  }

  const profiles: Partial<Record<ProfileName, LedgerProfile>> = {};

  for (const name of PROFILE_NAMES) {
    const entry = jsonField(profilesValue, name);

    if (entry === undefined) {
      continue;
    }

    const checksumValue = isJsonObject(entry) ? jsonField(entry, "checksum") : undefined;

    if (!isJsonObject(entry) || checksumValue === undefined || !isString(checksumValue)) {
      throw new Error(`Invalid ${name} entry in Agent Kit profile ledger: ${ledgerPath}`);
    }

    profiles[name] = { checksum: checksumValue };
  }

  return { profiles, version: LEDGER_VERSION };
}

async function writeLedger(ledgerPath: string, ledger: Ledger): Promise<void> {
  await atomicWrite(ledgerPath, `${JSON.stringify(ledger, null, 2)}\n`);
}

interface PlannedProfile {
  readonly action: ProfileAction;
  readonly template: Template;
}

async function classifyProfile(
  paths: InstallPaths,
  ledger: Ledger,
  template: Template,
): Promise<ProfileAction> {
  const targetPath = path.join(paths.agentsDir, `${template.name}.toml`);
  const installed = await readOptional(targetPath);

  if (installed === null) {
    return { detail: "profile is not installed", kind: "create", name: template.name, targetPath };
  }

  const installedChecksum = checksum(installed);

  if (installedChecksum === template.checksum) {
    return {
      detail: "profile matches the plugin",
      kind: "unchanged",
      name: template.name,
      targetPath,
    };
  }

  if (installedChecksum === ledger.profiles[template.name]?.checksum) {
    return {
      detail: "previously managed profile has an update",
      kind: "update",
      name: template.name,
      targetPath,
    };
  }

  return {
    detail: "profile is unmanaged or was modified locally",
    kind: "conflict",
    name: template.name,
    targetPath,
  };
}

async function loadPlan(options: InstallOptions): Promise<ReadonlyArray<PlannedProfile>> {
  const paths = resolvePaths(options);

  const [templates, ledger] = await Promise.all([
    loadTemplates(paths.assetsDir),
    readLedger(paths.ledgerPath),
  ]);

  return await Promise.all(
    templates.map(async (template) => ({
      action: await classifyProfile(paths, ledger, template),
      template,
    })),
  );
}

export async function planProfiles(options: InstallOptions): Promise<ReadonlyArray<ProfileAction>> {
  const plan = await loadPlan(options);

  return plan.map((entry) => entry.action);
}

export async function applyProfiles(
  options: InstallOptions,
): Promise<ReadonlyArray<ProfileAction>> {
  const paths = resolvePaths(options);
  const plan = await loadPlan(options);
  const conflicts = plan.filter((entry) => entry.action.kind === "conflict");

  if (conflicts.length > 0) {
    throw new Error(
      `Refusing to overwrite conflicting profiles: ${conflicts.map((entry) => entry.action.name).join(", ")}`,
    );
  }

  await mkdir(paths.agentsDir, { recursive: true });
  const profiles: Partial<Record<ProfileName, LedgerProfile>> = {};

  for (const entry of plan) {
    if (entry.action.kind === "create" || entry.action.kind === "update") {
      await atomicWrite(entry.action.targetPath, entry.template.content);
    }

    profiles[entry.template.name] = { checksum: entry.template.checksum };
  }

  await writeLedger(paths.ledgerPath, { profiles, version: LEDGER_VERSION });

  return plan.map((entry) => entry.action);
}

export async function configIssues(options: InstallOptions): Promise<ReadonlyArray<string>> {
  const { configPath } = resolvePaths(options);
  const content = await readOptional(configPath);

  if (content === null) {
    return [`missing Codex config: ${configPath}`];
  }

  let parsed: JsonObject;

  try {
    const rawConfig = Bun.TOML.parse(content);

    if (!isJson(rawConfig)) {
      throw new Error(`${configPath} must contain an object.`);
    }

    parsed = asJsonObject(rawConfig, configPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return [`invalid Codex config: ${message}`];
  }

  const agentsValue = jsonField(parsed, "agents");

  if (agentsValue === undefined || !isJsonObject(agentsValue)) {
    return ["missing [agents] table in Codex config"];
  }

  const agents = agentsValue;
  const issues: Array<string> = [];

  for (const key of ["scout", "builder", "reviewer"] as const) {
    const expected = desiredAgentConfig[key];
    const actual = jsonField(agents, key);

    if (actual === undefined || !isJsonObject(actual)) {
      issues.push(`missing [agents.${key}] table in Codex config`);
      continue;
    }

    for (const roleKey of ["description", "config_file"] as const) {
      const roleExpected = expected[roleKey];

      if (actual[roleKey] !== roleExpected) {
        issues.push(`[agents.${key}].${roleKey} must be ${JSON.stringify(roleExpected)}`);
      }
    }
  }

  return issues;
}

export async function inspectStatus(options: InstallOptions): Promise<StatusResult> {
  const [profiles, issues] = await Promise.all([planProfiles(options), configIssues(options)]);

  return {
    configIssues: issues,
    healthy: profiles.every((profile) => profile.kind === "unchanged") && issues.length === 0,
    profiles,
  };
}

export async function uninstallProfiles(
  options: InstallOptions,
): Promise<
  Readonly<{ preserved: ReadonlyArray<ProfileName>; removed: ReadonlyArray<ProfileName> }>
> {
  const paths = resolvePaths(options);
  const ledger = await readLedger(paths.ledgerPath);
  const remaining: Partial<Record<ProfileName, LedgerProfile>> = {};
  const removed: Array<ProfileName> = [];
  const preserved: Array<ProfileName> = [];

  for (const name of PROFILE_NAMES) {
    const managed = ledger.profiles[name];

    if (managed === undefined) {
      continue;
    }

    const targetPath = path.join(paths.agentsDir, `${name}.toml`);
    const installed = await readOptional(targetPath);

    if (installed === null) {
      removed.push(name);
      continue;
    }

    if (checksum(installed) === managed.checksum) {
      await unlink(targetPath);
      removed.push(name);
      continue;
    }

    remaining[name] = managed;
    preserved.push(name);
  }

  if (Object.keys(remaining).length === 0) {
    await rm(paths.ledgerPath, { force: true });
  } else {
    await writeLedger(paths.ledgerPath, { profiles: remaining, version: LEDGER_VERSION });
  }

  return { preserved, removed };
}

function formatActions(actions: ReadonlyArray<ProfileAction>): string {
  return actions
    .map((action) => `${action.kind.padEnd(9)} ${action.name}: ${action.detail}`)
    .join("\n");
}

function parseCliArgs(args: ReadonlyArray<string>) {
  const command = args[0] ?? "status";
  const homeIndex = args.indexOf("--codex-home");
  const explicitHome = homeIndex >= 0 ? args[homeIndex + 1] : undefined;

  if (homeIndex >= 0 && explicitHome === undefined) {
    throw new Error("--codex-home requires a path.");
  }

  return {
    command,
    options: {
      codexHome: explicitHome ?? process.env.CODEX_HOME ?? path.join(homedir(), ".codex"),
    },
  };
}

async function main(): Promise<void> {
  const { command, options } = parseCliArgs(Bun.argv.slice(2));

  if (command === "plan") {
    process.stdout.write(`${formatActions(await planProfiles(options))}\n`);

    return;
  }

  if (command === "apply") {
    process.stdout.write(`${formatActions(await applyProfiles(options))}\n`);
    process.stdout.write(
      "Profiles installed. Update config.toml as described by the setup skill, then run status.\n",
    );

    return;
  }

  if (command === "status") {
    const status = await inspectStatus(options);

    process.stdout.write(`${formatActions(status.profiles)}\n`);

    for (const issue of status.configIssues) {
      process.stdout.write(`config    ${issue}\n`);
    }

    if (!status.healthy) {
      process.exitCode = 1;
    }

    return;
  }

  if (command === "uninstall") {
    const result = await uninstallProfiles(options);

    process.stdout.write(`removed   ${result.removed.join(", ") || "none"}\n`);
    process.stdout.write(`preserved ${result.preserved.join(", ") || "none"}\n`);

    return;
  }

  throw new Error(`Unknown command: ${command}. Expected plan, apply, status, or uninstall.`);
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
