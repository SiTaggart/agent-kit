import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  isJson,
  isJsonArray,
  isJsonObject,
  isString,
  type Json,
  type JsonObject,
} from "../src/json";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..");

const pluginRoot = path.join(repoRoot, "plugins/p3stack");

const read = (file: string) => readFileSync(path.join(pluginRoot, file), "utf8");

function readObject(text: string): JsonObject {
  const parsed = JSON.parse(text);

  if (!isJson(parsed) || !isJsonObject(parsed)) {
    throw new Error("expected a JSON object");
  }

  return parsed;
}

function parseChoice(value: Json, label: string): Choice {
  if (!isJsonObject(value)) {
    throw new Error(`${label} is not an object`);
  }

  const model = value.model;
  const providerInstanceId = value.providerInstanceId;
  const options = value.options;

  if (model === undefined || !isString(model)) {
    throw new Error(`${label} model`);
  }

  if (providerInstanceId === undefined || !isString(providerInstanceId)) {
    throw new Error(`${label} provider`);
  }

  if (options === undefined || !isJsonObject(options)) {
    throw new Error(`${label} options`);
  }

  const parsed: Record<string, string> = {};

  for (const [key, option] of Object.entries(options)) {
    if (!isString(option)) {
      throw new Error(`${label} option ${key}`);
    }

    parsed[key] = option;
  }

  return { model, options: parsed, providerInstanceId };
}

// Mirrors the plugin .gitignore so local installs are not checked.
const IGNORED = new Set(["node_modules", ".DS_Store"]);

const PORT_LOCAL_SKILL = "skills/setup-pstack/";

const IMPLICIT_SKILLS = new Set([
  "setup-pstack",
  "deslop",
  "control-cli",
  "verify-this",
  "browser-use",
]);

const PANEL_ROLES = [
  "arena runners",
  "arena cross-judge pool",
  "architect runners",
  "interrogate reviewers",
];

const SINGLE_ROLES = [
  "feature, refactoring",
  "bug-fix",
  "perf-issue",
  "hillclimb",
  "judgment",
  "prose",
  "hardest tasks",
  "how explorer",
  "swarm workers",
];

const EFFORT_LADDER = ["low", "medium", "high", "xhigh"];

const BUDGET_CAPS = { large: "xhigh", medium: "high", small: "medium", unlimited: "xhigh" };

const EFFORT_KEYS = {
  antigravity: "thought_level",
  claudeAgent: "effort",
  codex: "reasoningEffort",
};

function budgetCap(budget: string): string | undefined {
  switch (budget) {
    case "large":
      return BUDGET_CAPS.large;
    case "medium":
      return BUDGET_CAPS.medium;
    case "small":
      return BUDGET_CAPS.small;
    case "unlimited":
      return BUDGET_CAPS.unlimited;
    default:
      return undefined;
  }
}

function effortKey(provider: string): string | undefined {
  switch (provider) {
    case "antigravity":
      return EFFORT_KEYS.antigravity;
    case "claudeAgent":
      return EFFORT_KEYS.claudeAgent;
    case "codex":
      return EFFORT_KEYS.codex;
    default:
      return undefined;
  }
}

interface Choice {
  model: string;
  options: Record<string, string>;
  providerInstanceId: string;
}

function expectValidChoice(choice: Choice, label: string, cap = "xhigh"): void {
  expect(Object.keys(choice).sort(), label).toEqual(["model", "options", "providerInstanceId"]);
  const key = effortKey(choice.providerInstanceId);

  if (!key) {
    throw new Error(`${label} uses unsupported provider ${choice.providerInstanceId}`);
  }

  expect(Object.keys(choice.options), label).toEqual([key]);
  const rank = EFFORT_LADDER.indexOf(choice.options[key] ?? "");
  expect(rank, label).toBeGreaterThanOrEqual(0);
  expect(rank, label).toBeLessThanOrEqual(EFFORT_LADDER.indexOf(cap));
}

const pinOf = (readme: string) =>
  readme.match(/pinned to `([0-9a-f]{40})` \((v[\d.]+)\)/)?.slice(1);

function listFiles(root: string, relative: string): Array<string> {
  const absolute = path.join(root, relative);

  if (!statSync(absolute).isDirectory()) {
    return [relative];
  }

  return readdirSync(absolute)
    .filter((name) => !IGNORED.has(name) && !name.endsWith(".log"))
    .flatMap((name) => listFiles(root, path.join(relative, name)));
}

function expectLinksResolve(file: string): void {
  for (const link of read(file).matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = link[1] ?? "";

    if (target.includes(":") || target.startsWith("#")) {
      continue;
    }

    expect(
      existsSync(path.resolve(pluginRoot, path.dirname(file), target.split("#")[0] ?? "")),
      `${file} -> ${target}`,
    ).toBe(true);
  }
}

test("both catalogs publish P3Stack with manifests that match its release", () => {
  const claude = JSON.parse(
    readFileSync(path.join(repoRoot, ".claude-plugin/marketplace.json"), "utf8"),
  );

  const codex = JSON.parse(
    readFileSync(path.join(repoRoot, ".agents/plugins/marketplace.json"), "utf8"),
  );

  const claudeEntry = claude.plugins.find((entry: { name: string }) => entry.name === "p3stack");
  const codexEntry = codex.plugins.find((entry: { name: string }) => entry.name === "p3stack");
  const claudeManifest = JSON.parse(read(".claude-plugin/plugin.json"));
  const codexManifest = JSON.parse(read(".codex-plugin/plugin.json"));
  const antigravityManifest = JSON.parse(read(".antigravity-plugin/plugin.json"));

  expect(claudeEntry.source).toBe("./plugins/p3stack");
  expect(codexEntry.source.path).toBe("./plugins/p3stack");

  for (const manifest of [claudeManifest, codexManifest, antigravityManifest]) {
    expect(manifest.name).toBe("p3stack");
    expect(manifest.version).toBe(claudeEntry.version);

    for (const component of ["hooks", "rules", "apps", "mcpServers", "agents"]) {
      expect(manifest[component]).toBeUndefined();
    }
  }

  expect(claudeManifest.skills).toBe("./skills/");
  expect(codexManifest.skills).toBe("./skills/");
  expect(antigravityManifest.skills).toBeUndefined();
  expect(existsSync(path.join(pluginRoot, antigravityManifest.logo))).toBe(true);
  expect(codexEntry.version).toBe(claudeEntry.version);
  const pin = pinOf(read("README.md"));
  // A port-only release adds a -N suffix to the upstream version.
  expect(claudeManifest.version).toMatch(/^\d+\.\d+\.\d+(-\d+)?$/);
  expect(pin?.[1]).toBe(`v${claudeManifest.version.replace(/-\d+$/, "")}`);
  expect(existsSync(path.join(pluginRoot, codexManifest.interface.logo))).toBe(true);

  const cursor = JSON.parse(
    readFileSync(path.join(repoRoot, ".cursor-plugin/marketplace.json"), "utf8"),
  );

  expect(cursor.plugins.some((entry: { name: string }) => entry.name === "p3stack")).toBe(false);
});

test("every skill resolves the runtime adapter and keeps its activation policy", () => {
  const skills = readdirSync(path.join(pluginRoot, "skills")).filter((name) => !IGNORED.has(name));
  expect(skills).not.toContain("sync-p3stack");

  for (const skill of skills) {
    const file = `skills/${skill}/SKILL.md`;
    const body = read(file);
    const frontmatter = Bun.YAML.parse(body.split("---")[1] ?? "");
    expect(frontmatter, skill).toMatchObject({ description: expect.any(String), name: skill });
    expect(body, skill).toContain("../../RUNTIME.md");

    if (skill !== "setup-pstack") {
      expect(body, skill).not.toMatch(
        /\.cursor\/|claude-fable-|grok-4\.|gpt-5\.6-sol-max|subagent_type/,
      );
    }

    if (IMPLICIT_SKILLS.has(skill)) {
      expect(frontmatter, skill).not.toHaveProperty("disable-model-invocation");
    } else {
      expect(read(`skills/${skill}/agents/openai.yaml`), skill).toContain(
        "allow_implicit_invocation: false",
      );
      expect(frontmatter, skill).toHaveProperty("disable-model-invocation", true);
    }

    expectLinksResolve(file);
  }

  expect(listFiles(pluginRoot, PORT_LOCAL_SKILL)).toEqual([`${PORT_LOCAL_SKILL}SKILL.md`]);
});

test("the guide and README ship with the plugin and resolve their links", () => {
  const pages = listFiles(pluginRoot, "docs/guide").filter((file) => file.endsWith(".md"));
  expect(pages).toHaveLength(11);

  for (const file of ["README.md", ...pages]) {
    expectLinksResolve(file);
  }
});

test("the T3 setup skill resolves its links and keeps the effort ceiling", () => {
  const body = read(`${PORT_LOCAL_SKILL}SKILL.md`);
  const frontmatter = Bun.YAML.parse(body.split("---")[1] ?? "");
  expect(frontmatter).toMatchObject({ description: expect.any(String), name: "setup-pstack" });
  expect(frontmatter).not.toHaveProperty("disable-model-invocation");
  expect(body).toContain("orchestrator_capabilities");
  expect(body).toContain("~/.agents/p3stack-models.json");
  const example = readObject(body.split("```json\n")[1]?.split("```")[0] ?? "null");

  const cap =
    example.budget !== undefined && isString(example.budget)
      ? budgetCap(example.budget)
      : undefined;

  if (!cap) {
    throw new Error(`setup example has unknown budget ${example.budget}`);
  }

  const roles = Object.keys(JSON.parse(read("models.json")));

  for (const [role, value] of Object.entries(example)) {
    if (role === "budget") {
      continue;
    }

    expect(roles).toContain(role);

    if (isString(value)) {
      expect(["inherit-parent", "auto"]).toContain(value);
    } else {
      const choices = isJsonArray(value) ? value : [value];

      for (const choice of choices) {
        expectValidChoice(
          parseChoice(choice, `setup example ${role}`),
          `setup example ${role}`,
          cap,
        );
      }
    }
  }

  for (const link of body.matchAll(/\]\(([^)]+)\)/g)) {
    const target = link[1] ?? "";
    expect(existsSync(path.resolve(pluginRoot, PORT_LOCAL_SKILL, target))).toBe(true);
  }
});

test("model defaults cover every PStack role with delegate_task targets on the effort ladder", () => {
  const models = readObject(read("models.json"));
  expect(Object.keys(models).sort()).toEqual([...SINGLE_ROLES, ...PANEL_ROLES].sort());

  for (const [role, value] of Object.entries(models)) {
    expect(isJsonArray(value), role).toBe(PANEL_ROLES.includes(role));

    const choices = isJsonArray(value)
      ? value.map((choice) => parseChoice(choice, role))
      : [parseChoice(value, role)];

    if (isJsonArray(value)) {
      expect(new Set(choices.map((choice) => choice.providerInstanceId)).size, role).toBe(
        choices.length,
      );
    }

    for (const choice of choices) {
      expectValidChoice(choice, role);
    }
  }
});

test("the runtime adapter maps upstream mechanisms to T3 tools and keeps the merge rule", () => {
  const runtime = read("RUNTIME.md");
  expect(runtime).toContain("Never merge, enable auto-merge, or use a merge queue.");

  for (const tool of [
    "delegate_task",
    "task_status",
    "t3_thread_launch",
    "t3_thread_group",
    "t3_pending_request",
    "watch_pull_request",
    "schedule_task",
    "link_pull_request",
    "t3_thread_search",
    "orchestrator_capabilities",
  ]) {
    expect(runtime).toContain(`\`${tool}\``);
  }

  expect(runtime).toContain("~/.agents/p3stack-models.json");
  expect(runtime).not.toMatch(/spawn_agent\(|fork_turns|codex-sessions\.py/);

  for (const file of [
    "CODEX.md",
    "CLAUDE-CODE.md",
    "models.claude.json",
    "scripts/codex-sessions.py",
  ]) {
    expect(existsSync(path.join(pluginRoot, file)), file).toBe(false);
  }
});

const SCRIPTS = path.join(pluginRoot, "skills/poteto-mode/scripts");

interface HarnessStores {
  antigravity: string;
  antigravityT3: string;
  claude: string;
  codex: string;
  env: Record<string, string>;
  grok: string;
}

function harnessStores(directory: string): HarnessStores {
  const stores = {
    antigravity: path.join(directory, "home", ".gemini", "antigravity-cli"),
    antigravityT3: path.join(
      directory,
      "home/.t3/userdata/providers/antigravity/instance/antigravity-acp",
    ),
    claude: path.join(directory, "claude-home", "projects"),
    codex: path.join(directory, "codex-home", "sessions"),
    grok: path.join(directory, "grok-home", "sessions"),
  };

  for (const store of Object.values(stores)) {
    mkdirSync(store, { recursive: true });
  }

  return {
    ...stores,
    env: {
      CLAUDE_CONFIG_DIR: path.join(directory, "claude-home"),
      CODEX_HOME: path.join(directory, "codex-home"),
      GROK_HOME: path.join(directory, "grok-home"),
      HOME: path.join(directory, "home"),
    },
  };
}

function writeCodexSession(stores: HarnessStores, id: string, cwd: string): string {
  const file = path.join(stores.codex, "2026", `${id}.jsonl`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(
    file,
    `${JSON.stringify({ payload: { cwd, id }, type: "session_meta" })}\n{"type":"response_item","payload":"SECRET MESSAGE"}\n`,
  );

  return file;
}

function writeClaudeSession(stores: HarnessStores, id: string, cwd: string): string {
  const file = path.join(stores.claude, cwd.replaceAll(/[^A-Za-z0-9]/g, "-"), `${id}.jsonl`);
  mkdirSync(path.dirname(file), { recursive: true });
  const header = JSON.stringify({ content: "SECRET MESSAGE", type: "queue-operation" });
  writeFileSync(
    file,
    `${header}\n${JSON.stringify({ cwd, message: "SECRET MESSAGE", sessionId: id, type: "user" })}\n`,
  );

  return file;
}

function writeGrokSession(stores: HarnessStores, id: string, cwd: string): string {
  const session = path.join(stores.grok, encodeURIComponent(cwd), id);
  mkdirSync(session, { recursive: true });
  writeFileSync(path.join(session, "chat_history.jsonl"), '{"content":"SECRET MESSAGE"}\n');

  return path.join(session, "chat_history.jsonl");
}

function writeAntigravitySession(store: string, id: string, cwd: string): void {
  mkdirSync(path.join(store, "conversations"), { recursive: true });
  writeFileSync(path.join(store, "conversations", `${id}.db`), "SECRET MESSAGE");
  const db = new Database(path.join(store, "conversation_summaries.db"));
  // Antigravity uses WAL, which SQLite cannot open read-only after a clean close.
  db.run("PRAGMA journal_mode = WAL");
  db.run(
    "CREATE TABLE IF NOT EXISTS conversation_summaries (conversation_id text, preview text, workspace_uris text, last_modified_time datetime)",
  );
  db.run("INSERT INTO conversation_summaries VALUES (?, ?, ?, ?)", [
    id,
    "SECRET MESSAGE",
    JSON.stringify([`file://${encodeURI(cwd)}`]),
    "0001-01-01 00:00:00+00:00",
  ]);
  db.close();
}

interface AuditFixture {
  antigravityTree: string;
  bin: string;
  codexTree: string;
  grokTree: string;
  idleTree: string;
  repository: string;
  stores: HarnessStores;
}

function runGit(...args: Array<string>): void {
  const result = spawnSync("git", args, { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
}

function prepareAudit(directory: string): AuditFixture {
  const stores = harnessStores(directory);
  const repository = path.join(directory, "repository");
  const codexTree = path.join(directory, "codex-tree");
  const grokTree = path.join(directory, "grok-tree");
  const antigravityTree = path.join(directory, "antigravity-tree");
  const idleTree = path.join(directory, "idle-tree");
  const bin = path.join(directory, "bin");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "gh"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });

  runGit("init", "--initial-branch=main", repository);
  runGit(
    "-C",
    repository,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.com",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--allow-empty",
    "-m",
    "fixture",
  );
  runGit("-C", repository, "update-ref", "refs/remotes/origin/main", "HEAD");

  for (const tree of [codexTree, grokTree, antigravityTree, idleTree]) {
    runGit("-C", repository, "worktree", "add", "--detach", tree);
  }

  const old = new Date("2026-01-02T12:00:00Z");
  const codexFile = writeCodexSession(stores, "codex-old", codexTree);
  utimesSync(codexFile, old, old);
  writeClaudeSession(stores, "claude-new", codexTree);
  writeGrokSession(stores, "grok-only", grokTree);
  writeAntigravitySession(stores.antigravityT3, "antigravity-only", antigravityTree);

  return { antigravityTree, bin, codexTree, grokTree, idleTree, repository, stores };
}

function runAudit(script: string, fixture: AuditFixture, cwd?: string) {
  return spawnSync("bash", [script, fixture.repository], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...fixture.stores.env, PATH: `${fixture.bin}:${process.env.PATH}` },
  });
}

function expectAuditSessions(
  result: { status: number | null; stderr: string; stdout: string },
  fixture: AuditFixture,
): void {
  expect(result.status, result.stderr).toBe(0);
  const today = spawnSync("date", ["+%Y-%m-%d"], { encoding: "utf8" }).stdout.trim();
  expect(result.stdout).toContain(`\t${today}/claude\tverify-recent-chat\t${fixture.codexTree}`);
  expect(result.stdout).toContain(`\t${today}/grok\tverify-recent-chat\t${fixture.grokTree}`);
  expect(result.stdout).toContain(
    `\t${today}/antigravity\tverify-recent-chat\t${fixture.antigravityTree}`,
  );
  expect(result.stdout).toContain(`\tunknown\treview-merged\t${fixture.idleTree}`);
  expect(result.stderr).not.toContain("No such file");
  expect(result.stderr).not.toContain("Session history is unknown");
}

function indexSessions(stores: HarnessStores, workspaces: Array<string>) {
  const args = workspaces.flatMap((workspace) => ["--workspace", workspace]);

  return spawnSync("python3", [path.join(SCRIPTS, "harness-sessions.py"), ...args], {
    encoding: "utf8",
    env: { ...process.env, ...stores.env },
  });
}

test("the session indexer reads every harness store for exact workspaces", () => {
  const directory = realpathSync(mkdtempSync(path.join(tmpdir(), "p3stack-sessions-")));

  try {
    const stores = harnessStores(directory);
    const workspace = path.join(directory, "repo");
    const nested = path.join(workspace, "nested-worktree");
    const neighbor = `${workspace}-other`;
    writeCodexSession(stores, "codex-root", workspace);
    writeCodexSession(stores, "codex-neighbor", neighbor);
    writeClaudeSession(stores, "claude-subdir", path.join(workspace, "src"));
    writeClaudeSession(stores, "claude-neighbor", neighbor);
    writeGrokSession(stores, "grok-nested", nested);
    writeGrokSession(stores, "grok-neighbor", neighbor);
    writeAntigravitySession(stores.antigravity, "antigravity-cli", path.join(workspace, "a b"));
    writeAntigravitySession(stores.antigravityT3, "antigravity-t3", nested);
    writeAntigravitySession(stores.antigravityT3, "antigravity-neighbor", neighbor);

    const result = indexSessions(stores, [workspace, nested]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).not.toContain("SECRET MESSAGE");
    const { sessions, unavailable } = JSON.parse(result.stdout);
    expect(unavailable).toEqual([]);

    const found = Object.fromEntries(
      sessions.map((s: { harness: string; id: string; workspace: string }) => [
        s.id,
        [s.harness, s.workspace],
      ]),
    );

    expect(found).toEqual({
      "antigravity-cli": ["antigravity", workspace],
      "antigravity-t3": ["antigravity", nested],
      "claude-subdir": ["claude", workspace],
      "codex-root": ["codex", workspace],
      "grok-nested": ["grok", nested],
    });

    rmSync(path.join(directory, "grok-home"), { recursive: true });
    const missing = indexSessions(stores, [workspace]);
    expect(missing.status).toBe(0);
    expect(JSON.parse(missing.stdout).unavailable).toEqual([
      { harness: "grok", root: stores.grok },
    ]);
    expect(missing.stderr).toContain("grok sessions are unavailable");

    const healthyStore = path.join(directory, "home", ".gemini", "antigravity");
    writeAntigravitySession(healthyStore, "antigravity-healthy", workspace);
    writeFileSync(path.join(stores.antigravity, "conversation_summaries.db"), "not a database");
    const unreadable = indexSessions(stores, [workspace]);
    expect(unreadable.status, unreadable.stderr).toBe(0);
    const partial = JSON.parse(unreadable.stdout);
    expect(partial.unavailable).toContainEqual({
      harness: "antigravity",
      root: stores.antigravity,
    });
    expect(partial.sessions.map((s: { id: string }) => s.id)).toContain("antigravity-healthy");
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test("the worktree audit reports the newest session from any harness", () => {
  const directory = realpathSync(mkdtempSync(path.join(tmpdir(), "p3stack-audit-")));

  try {
    const fixture = prepareAudit(directory);
    expectAuditSessions(runAudit(path.join(SCRIPTS, "worktree-audit.sh"), fixture), fixture);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test("a relative path and a symlink both find date.sh and harness-sessions.py", () => {
  const directory = realpathSync(mkdtempSync(path.join(tmpdir(), "p3stack-audit-path-")));

  try {
    const fixture = prepareAudit(directory);
    const launch = path.join(directory, "launch");
    mkdirSync(launch);
    const relative = path.relative(launch, path.join(SCRIPTS, "worktree-audit.sh"));
    expectAuditSessions(runAudit(relative, fixture, launch), fixture);

    const linkDir = path.join(directory, "linked");
    mkdirSync(linkDir);
    symlinkSync(
      path.relative(linkDir, path.join(SCRIPTS, "worktree-audit.sh")),
      path.join(linkDir, "worktree-audit.sh"),
    );
    expectAuditSessions(runAudit(path.join(linkDir, "worktree-audit.sh"), fixture), fixture);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});
