import { readdir } from "node:fs/promises";
import path from "node:path";
import { pathExists, readText } from "./fs";
import { isJson, isJsonObject, isString, type Json, type JsonObject, readJson } from "./json";
import {
  HARNESSES,
  MARKETPLACE_ID,
  PLUGIN_IDS,
  RETIRED_PATHS,
  type HarnessAdapter,
  type ManifestKind,
  type PluginId,
} from "./plugin-bundle";

export interface ValidationFailure {
  message: string;
  path: string;
}

export interface ValidationReport {
  failures: ReadonlyArray<ValidationFailure>;
  ok: boolean;
}

const COMPONENT_KEYS = new Set([
  "skills",
  "hooks",
  "rules",
  "agents",
  "commands",
  "mcpServers",
  "apps",
  "instructions",
]);

const HOOK_SCRIPTS: Record<ManifestKind, string> = {
  "antigravity-plugin": "antigravity-shell-hook.sh",
  "claude-plugin": "prevent-main-commit.sh",
  "codex-plugin": "prevent-main-commit.sh",
  "cursor-plugin": "cursor-shell-hook.sh",
};

const HOOK_WRAPPERS = [
  {
    label: "Cursor",
    path: "plugins/hooks/hooks/scripts/cursor-shell-hook.sh",
  },
  {
    label: "Antigravity",
    path: "plugins/hooks/hooks/scripts/antigravity-shell-hook.sh",
  },
] as const;

export async function validatePluginBundle(root: string): Promise<ValidationReport> {
  const failures: Array<ValidationFailure> = [];
  const adapters: ReadonlyArray<HarnessAdapter> = [...new Set(Object.values(HARNESSES))];

  for (const relPath of RETIRED_PATHS) {
    if (await pathExists(path.join(root, relPath))) {
      failures.push({ message: "Retired path must be removed.", path: relPath });
    }
  }

  for (const adapter of adapters) {
    if (adapter.marketplacePath) {
      const marketplacePath = adapter.marketplacePath;
      await inspectJson(
        root,
        marketplacePath,
        (document) => {
          return inspectMarketplace(document, adapter, marketplacePath);
        },
        failures,
      );
    }

    for (const id of adapter.pluginIds) {
      const pluginRoot = `plugins/${id}`;
      const manifestPath = `${pluginRoot}/${adapter.manifestPath}`;
      await inspectJson(
        root,
        manifestPath,
        (document) => {
          return inspectPluginManifest(document, adapter, manifestPath, id);
        },
        failures,
      );

      if (id === "hooks") {
        const configPath = `${pluginRoot}/${adapter.hooksPath}`;
        await requirePath(root, configPath, failures);

        if (await pathExists(path.join(root, configPath))) {
          const script = HOOK_SCRIPTS[adapter.kind];

          if (!(await readText(path.join(root, configPath))).includes(script)) {
            failures.push({ message: `Hook config must name ${script}.`, path: configPath });
          }
        }
      }
    }
  }

  for (const id of PLUGIN_IDS) {
    const pluginRoot = `plugins/${id}`;
    await requirePath(root, `${pluginRoot}/README.md`, failures);

    if (id === "hooks") {
      if (await pathExists(path.join(root, pluginRoot, "skills"))) {
        failures.push({ message: "Hooks must not bundle skills.", path: `${pluginRoot}/skills` });
      }
    } else {
      await requirePath(root, `${pluginRoot}/skills`, failures);

      for (const hookRel of ["hooks", "hooks.json"]) {
        if (await pathExists(path.join(root, pluginRoot, hookRel))) {
          failures.push({
            message: "Command safeguards belong only in the hooks plugin.",
            path: `${pluginRoot}/${hookRel}`,
          });
        }
      }
    }
  }

  for (const script of [
    "prevent-main-commit.sh",
    "cursor-shell-hook.sh",
    "antigravity-shell-hook.sh",
  ]) {
    await requirePath(root, `plugins/hooks/hooks/scripts/${script}`, failures);
  }

  for (const wrapper of HOOK_WRAPPERS) {
    if (
      (await pathExists(path.join(root, wrapper.path))) &&
      !(await readText(path.join(root, wrapper.path))).includes("prevent-main-commit.sh")
    ) {
      failures.push({
        message: `${wrapper.label} wrapper must call the shared policy script.`,
        path: wrapper.path,
      });
    }
  }

  return { failures, ok: failures.length === 0 };
}

const HARNESS_COMMANDS = new Set(["loop", "plugin", "plugins", "review"]);

const FILESYSTEM_COMMAND_TOKENS = new Set(["tmp"]);

const COMMAND_NAME = String.raw`[a-z][a-z0-9]*?(?:-[a-z0-9]+)*`;

export async function inspectCommandIndex(root: string): Promise<ValidationReport> {
  const failures: Array<ValidationFailure> = [];
  const skills = new Map<string, Array<string>>();

  for (const rel of await skillFiles(root)) {
    const dir = path.basename(path.dirname(rel));
    const owners = skills.get(dir) ?? [];
    owners.push(rel);
    skills.set(dir, owners);
    const frontmatter = frontmatterName(await readText(path.join(root, rel)));

    if (frontmatter !== dir) {
      failures.push({
        message: `Frontmatter name ${JSON.stringify(frontmatter)} must equal the directory name ${JSON.stringify(dir)}.`,
        path: rel,
      });
    }
  }

  for (const rel of await commandSources(root)) {
    const text = await readText(path.join(root, rel));

    for (const name of commandNames(text)) {
      if (HARNESS_COMMANDS.has(name)) {
        continue;
      }

      const owners = skills.get(name) ?? [];

      if (owners.length === 1) {
        continue;
      }

      const message =
        owners.length === 0
          ? `Slash command /${name} does not resolve to plugins/*/skills/${name}/SKILL.md.`
          : `Slash command /${name} resolves to more than one skill: ${owners.join(", ")}.`;

      failures.push({ message, path: rel });
    }
  }

  failures.sort(
    (left, right) =>
      left.path.localeCompare(right.path) || left.message.localeCompare(right.message),
  );

  return { failures, ok: failures.length === 0 };
}

async function commandSources(root: string): Promise<ReadonlyArray<string>> {
  const sources = ["README.md", ...(await pluginReadmes(root)), ...(await skillFiles(root))];
  const present: Array<string> = [];

  for (const rel of sources) {
    if (await pathExists(path.join(root, rel))) {
      present.push(rel);
    }
  }

  return present;
}

async function pluginReadmes(root: string): Promise<ReadonlyArray<string>> {
  const pluginsDir = path.join(root, "plugins");

  if (!(await pathExists(pluginsDir))) {
    return [];
  }

  const names = (await readdir(pluginsDir)).sort();
  const files: Array<string> = [];

  for (const name of names) {
    const rel = `plugins/${name}/README.md`;

    if (await pathExists(path.join(root, rel))) {
      files.push(rel);
    }
  }

  return files;
}

async function skillFiles(root: string): Promise<ReadonlyArray<string>> {
  const pluginsDir = path.join(root, "plugins");

  if (!(await pathExists(pluginsDir))) {
    return [];
  }

  const files: Array<string> = [];

  for (const plugin of (await readdir(pluginsDir)).sort()) {
    const skillsDir = path.join(pluginsDir, plugin, "skills");

    if (!(await pathExists(skillsDir))) {
      continue;
    }

    for (const skill of (await readdir(skillsDir)).sort()) {
      const rel = `plugins/${plugin}/skills/${skill}/SKILL.md`;

      if (await pathExists(path.join(root, rel))) {
        files.push(rel);
      }
    }
  }

  return files;
}

function commandNames(text: string): ReadonlyArray<string> {
  const commandStart = new RegExp(
    String.raw`^/(?<name>${COMMAND_NAME})(?::(?<skill>${COMMAND_NAME}))?(?:[\s]|$|[.,;:!?])`,
  );

  const lineCommand = new RegExp(
    String.raw`^\s*/(?<name>${COMMAND_NAME})(?::(?<skill>${COMMAND_NAME}))?(?![\w/.-])`,
    "gm",
  );

  const bareCommand = new RegExp(
    String.raw`(?<![\w./<>'"{}])/(?<name>${COMMAND_NAME})(?::(?<skill>${COMMAND_NAME}))?(?![\w/.-])`,
    "g",
  );

  const found = new Set<string>();

  for (const match of text.matchAll(/`([^`]*)`/g)) {
    addSpan(found, commandStart, match[1] ?? "");
  }

  for (const match of text.matchAll(/"([^"\n]*)"/g)) {
    addSpan(found, commandStart, match[1] ?? "");
  }

  for (const match of text.matchAll(lineCommand)) {
    addName(found, match.groups);
  }

  for (const match of text.matchAll(bareCommand)) {
    addName(found, match.groups);
  }

  return [...found].sort();
}

function addSpan(found: Set<string>, commandStart: RegExp, content: string): void {
  const text = content.trim();

  if (/^\/[a-z0-9-]+\//.test(text)) {
    return;
  }

  addName(found, commandStart.exec(text)?.groups);
}

function addName(found: Set<string>, groups: { name?: string; skill?: string } | undefined): void {
  const name = groups?.skill || groups?.name;

  if (!name || FILESYSTEM_COMMAND_TOKENS.has(name)) {
    return;
  }

  found.add(name);
}

function frontmatterName(text: string): string | undefined {
  if (!text.startsWith("---\n") && !text.startsWith("---\r\n")) {
    return undefined;
  }

  const end = text.indexOf("\n---", 3);

  if (end === -1) {
    return undefined;
  }

  const block = text.slice(text.indexOf("\n") + 1, end);

  try {
    const parsed = Bun.YAML.parse(block);
    const record = isJson(parsed) ? asRecord(parsed) : undefined;
    const name = record?.name;

    return name !== undefined && isString(name) ? name : undefined;
  } catch {
    return undefined;
  }
}

export function namesInstructionFile(value: string): boolean {
  const normalized = value.trim().replaceAll("\\", "/").toLowerCase();
  const base = normalized.split("/").pop();

  return base === "agents.md" || base === "claude.md";
}

export function inspectPluginManifest(
  document: Json,
  adapter: HarnessAdapter,
  relPath: string,
  id: PluginId,
): ReadonlyArray<ValidationFailure> {
  const failures: Array<ValidationFailure> = [];
  const record = asRecord(document);

  if (!record) {
    return [{ message: "Plugin manifest must be a JSON object.", path: relPath }];
  }

  if (record.name !== id) {
    failures.push({ message: `Plugin name must be ${id}.`, path: relPath });
  }

  if (adapter.kind === "antigravity-plugin") {
    if (id === "hooks" && "skills" in record) {
      failures.push({ message: "Hooks must not declare skills.", path: relPath });
    }

    if ("hooks" in record) {
      failures.push({
        message:
          "Antigravity loads root hooks.json automatically; do not declare hooks in plugin.json.",
        path: relPath,
      });
    }

    if ("mcpServers" in record) {
      failures.push({
        message:
          "Antigravity loads root mcp_config.json automatically; do not declare mcpServers in plugin.json.",
        path: relPath,
      });
    }

    if ("rules" in record) {
      failures.push({
        message: "Antigravity loads rules/ automatically; do not declare rules in plugin.json.",
        path: relPath,
      });
    }
  } else if (id === "hooks") {
    if ("skills" in record) {
      failures.push({ message: "Hooks must not declare skills.", path: relPath });
    }

    if (adapter.kind === "claude-plugin") {
      if ("hooks" in record) {
        failures.push({
          message: "Claude loads hooks/hooks.json automatically; do not declare it again.",
          path: relPath,
        });
      }
    } else {
      checkPath(record.hooks, adapter.hooksPath, relPath, "hooks", failures);
    }
  } else {
    checkPath(record.skills, "skills/", relPath, "skills", failures);

    if ("hooks" in record) {
      failures.push({
        message: "Command safeguards belong only in the hooks plugin.",
        path: relPath,
      });
    }
  }

  if (adapter.kind === "cursor-plugin" && "rules" in record) {
    failures.push({ message: "Cursor plugin must not declare rules.", path: relPath });
  }

  for (const value of componentStrings(record)) {
    if (namesInstructionFile(value)) {
      failures.push({
        message: `Plugin components must not include ${path.basename(value)}.`,
        path: relPath,
      });
    }
  }

  return failures;
}

function inspectMarketplace(
  document: Json,
  adapter: HarnessAdapter,
  relPath: string,
): ReadonlyArray<ValidationFailure> {
  const record = asRecord(document);

  if (!record) {
    return [{ message: "Marketplace catalog must be a JSON object.", path: relPath }];
  }

  const failures: Array<ValidationFailure> = [];

  if (record.name !== MARKETPLACE_ID) {
    failures.push({ message: `Marketplace name must be ${MARKETPLACE_ID}.`, path: relPath });
  }

  if (adapter.kind !== "codex-plugin") {
    const owner = asRecord(record.owner);

    const ownerName = owner?.name;

    if (ownerName === undefined || !isString(ownerName) || !ownerName) {
      failures.push({ message: "Marketplace must include owner.name.", path: relPath });
    }
  }

  if (!Array.isArray(record.plugins)) {
    return [...failures, { message: "Marketplace must list plugins.", path: relPath }];
  }

  if (record.plugins.some((entry) => asRecord(entry)?.name === "agent-kit")) {
    failures.push({
      message: "Replace the retired agent-kit plugin with the four focused plugins.",
      path: relPath,
    });
  }

  for (const id of adapter.pluginIds) {
    const entries = record.plugins.filter((entry) => asRecord(entry)?.name === id);
    const entry = asRecord(entries[0]);

    if (entries.length !== 1 || !entry) {
      failures.push({ message: `Marketplace must list ${id} exactly once.`, path: relPath });
      continue;
    }

    const expected = `./plugins/${id}`;

    if (adapter.kind === "codex-plugin") {
      const source = asRecord(entry.source);

      if (source?.source !== "local" || source.path !== expected) {
        failures.push({
          message: `${id} source.path must be "${expected}" relative to the repo root.`,
          path: relPath,
        });
      }

      const policy = asRecord(entry.policy);

      const installation = policy?.installation;
      const authentication = policy?.authentication;

      if (
        installation === undefined ||
        authentication === undefined ||
        !isString(installation) ||
        !isString(authentication)
      ) {
        failures.push({
          message: `${id} must include policy.installation and policy.authentication.`,
          path: relPath,
        });
      }

      const category = entry.category;

      if (category === undefined || !isString(category) || !category) {
        failures.push({ message: `${id} must include category.`, path: relPath });
      }
    } else if (entry.source !== expected) {
      failures.push({ message: `${id} source must be "${expected}".`, path: relPath });
    }
  }

  return failures;
}

function normalizePath(text: string): string {
  return text.replace(/^\.\//, "").replace(/\/$/, "");
}

function checkPath(
  value: Json | undefined,
  expected: string,
  relPath: string,
  field: string,
  failures: Array<ValidationFailure>,
): void {
  if (value === undefined || !isString(value) || normalizePath(value) !== normalizePath(expected)) {
    failures.push({ message: `${field} must point at ${expected}.`, path: relPath });
  }
}

function componentStrings(value: Json | undefined, parentKey?: string): ReadonlyArray<string> {
  if (value !== undefined && isString(value)) {
    return parentKey && COMPONENT_KEYS.has(parentKey) ? [value] : [];
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry) => componentStrings(entry, parentKey));
  }

  const record = asRecord(value);

  return record
    ? Object.entries(record).flatMap(([key, entry]) => componentStrings(entry, key))
    : [];
}

async function requirePath(
  root: string,
  relPath: string,
  failures: Array<ValidationFailure>,
): Promise<void> {
  if (!(await pathExists(path.join(root, relPath)))) {
    failures.push({ message: "Required path is missing.", path: relPath });
  }
}

async function inspectJson(
  root: string,
  relPath: string,
  inspect: (document: Json) => ReadonlyArray<ValidationFailure>,
  failures: Array<ValidationFailure>,
): Promise<void> {
  const file = path.join(root, relPath);

  if (!(await pathExists(file))) {
    failures.push({ message: "Required JSON file is missing.", path: relPath });

    return;
  }

  try {
    failures.push(...inspect(readJson(await readText(file))));
  } catch (error) {
    failures.push({
      message: `JSON did not parse. ${error instanceof Error ? error.message : String(error)}`,
      path: relPath,
    });
  }
}

function asRecord(value: Json | undefined): JsonObject | undefined {
  if (value === undefined || !isJsonObject(value)) {
    return undefined;
  }

  return value;
}
