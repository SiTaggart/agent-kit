import { expect, test } from "bun:test";
import { cp, readdir } from "node:fs/promises";
import path from "node:path";
import { HARNESSES, PLUGIN_IDS } from "../src/plugin-bundle";
import { inspectPluginManifest, namesInstructionFile, validatePluginBundle } from "../src/validate";
import { makeTempRoot, readText, removeTempRoot, writeText } from "./helpers";

const repoRoot = path.resolve(import.meta.dir, "..");

const claudeAdapter = HARNESSES.claude;

const codexAdapter = HARNESSES.codex;

test("plugin bundle validator accepts this repo", async () => {
  const report = await validatePluginBundle(repoRoot);

  expect(report.failures).toEqual([]);
  expect(report.ok).toBe(true);
});

test("validator requires every supported plugin and rejects repository-root sources", async () => {
  const root = await makeTempRoot("agent-kit-marketplace-");
  const adapters = [claudeAdapter, codexAdapter, HARNESSES.cursor];

  try {
    for (const id of PLUGIN_IDS) {
      await cp(path.join(repoRoot, "plugins", id), path.join(root, "plugins", id), {
        recursive: true,
      });
    }

    for (const adapter of adapters) {
      await writeText(
        path.join(root, adapter.marketplacePath),
        await readText(path.join(repoRoot, adapter.marketplacePath)),
      );
    }

    expect((await validatePluginBundle(root)).failures).toEqual([]);

    const claudeCatalogPath = path.join(root, claudeAdapter.marketplacePath);
    const claudeCatalog = await readText(claudeCatalogPath);

    for (const id of ["p3stack", "lox"]) {
      const missingPlugin = JSON.parse(claudeCatalog);
      missingPlugin.plugins = missingPlugin.plugins.filter(
        (entry: { name: string }) => entry.name !== id,
      );
      await writeText(claudeCatalogPath, JSON.stringify(missingPlugin));
      expect((await validatePluginBundle(root)).failures).toContainEqual({
        message: `Marketplace must list ${id} exactly once.`,
        path: claudeAdapter.marketplacePath,
      });
    }

    await writeText(claudeCatalogPath, claudeCatalog);

    for (const adapter of adapters) {
      const catalogPath = path.join(root, adapter.marketplacePath);
      const original = await readText(catalogPath);
      await writeText(catalogPath, original.replace("./plugins/engineering", "./"));
      const report = await validatePluginBundle(root);
      expect(report.ok).toBe(false);
      expect(report.failures).toContainEqual({
        message: expect.stringContaining("source"),
        path: adapter.marketplacePath,
      });
      await writeText(catalogPath, original);
    }
  } finally {
    await removeTempRoot(root);
  }
});

test("Grok reuses the Cursor plugin files", () => {
  expect(HARNESSES.grok.manifestPath).toBe(HARNESSES.cursor.manifestPath);
  expect(HARNESSES.grok.hooksPath).toBe(HARNESSES.cursor.hooksPath);
  expect(HARNESSES.grok.kind).toBe("cursor-plugin");
});

test("core and LOX skills have one owner and relative skill references stay inside that plugin", async () => {
  const owners = new Map<string, string>();

  for (const id of ["engineering", "git", "knowledge", "lox"] as const) {
    const skills = await readdir(path.join(repoRoot, "plugins", id, "skills"));

    for (const name of skills) {
      expect(owners.has(name)).toBe(false);
      owners.set(name, id);
      expect(
        await Bun.file(path.join(repoRoot, "plugins", id, "skills", name, "SKILL.md")).exists(),
      ).toBe(true);
    }
  }

  expect(owners.has("orca-multi-review")).toBe(false);
  const markdown = new Bun.Glob("plugins/{engineering,git,knowledge,lox}/skills/**/*.md");

  for await (const file of markdown.scan(repoRoot)) {
    const body = await readText(path.join(repoRoot, file));

    for (const match of body.matchAll(/(?:\.\.\/)+([a-z][a-z0-9-]+)(?:\/|`)/g)) {
      const targetOwner = owners.get(match[1] ?? "");

      if (targetOwner) {
        expect(file, match[0]).toStartWith(`plugins/${targetOwner}/`);
      }
    }
  }
});

test("LOX exposes only the selected skills, requires explicit invocation, and resolves its own workflow", async () => {
  const pluginRoot = path.join(repoRoot, "plugins/lox");

  const names = [
    "adversarial-code-reviewing",
    "auto-review",
    "drafting-plans",
    "simplicity-review",
    "writing-pr-descriptions",
  ];

  expect((await readdir(path.join(pluginRoot, "skills"))).sort()).toEqual(names);

  for (const adapter of [HARNESSES.codex, HARNESSES.claude, HARNESSES.antigravity]) {
    const manifest = JSON.parse(await readText(path.join(pluginRoot, adapter.manifestPath)));
    expect(manifest.name).toBe("lox");

    if (adapter.kind === "antigravity-plugin") {
      expect(manifest.skills).toBeUndefined();
    } else {
      expect(manifest.skills).toBe("./skills/");
    }

    for (const component of ["hooks", "rules", "apps", "mcpServers", "agents"]) {
      expect(manifest[component]).toBeUndefined();
    }
  }

  for (const name of names) {
    const skillPath = path.join(pluginRoot, "skills", name, "SKILL.md");
    const body = await readText(skillPath);
    const frontmatter = Bun.YAML.parse(body.split("---")[1] ?? "");

    const metadata = Bun.YAML.parse(
      await readText(path.join(pluginRoot, "skills", name, "agents/openai.yaml")),
    );

    expect(frontmatter).toMatchObject({ "disable-model-invocation": true, name });
    expect(metadata).toMatchObject({ policy: { allow_implicit_invocation: false } });
    expect(body).not.toMatch(
      /general-code-reviewing|writing-tests|check-docs-updated|handling-codex-reviews|babysitting-prs/,
    );

    for (const match of body.matchAll(/\]\(([^)]+\.md)\)/g)) {
      const target = path.resolve(path.dirname(skillPath), match[1] ?? "");
      expect(target.startsWith(`${pluginRoot}/`)).toBe(true);
      expect(await Bun.file(target).exists()).toBe(true);
    }
  }

  const autoReview = await readText(path.join(pluginRoot, "skills/auto-review/SKILL.md"));
  expect(autoReview).toContain("../adversarial-code-reviewing/SKILL.md");
  expect(autoReview).toContain("../simplicity-review/SKILL.md");
});

test.each(["engineering", "git", "knowledge"] as const)(
  "%s cannot register command safeguards",
  (id) => {
    for (const adapter of [HARNESSES.claude, HARNESSES.codex, HARNESSES.cursor]) {
      const failures = inspectPluginManifest(
        { hooks: `./${adapter.hooksPath}`, name: id, skills: "./skills/" },
        adapter,
        `plugins/${id}/${adapter.manifestPath}`,
        id,
      );

      expect(failures).toContainEqual({
        message: "Command safeguards belong only in the hooks plugin.",
        path: `plugins/${id}/${adapter.manifestPath}`,
      });
    }
  },
);

test("retired mattpocock catalog is gone", async () => {
  expect(await Bun.file(path.join(repoRoot, "plugins", "marketplace.json")).exists()).toBe(false);
});

test("third-party skill provenance files are gone", async () => {
  expect(await Bun.file(path.join(repoRoot, "skills-lock.json")).exists()).toBe(false);
  expect(await Bun.file(path.join(repoRoot, ".skill-lock.json")).exists()).toBe(false);
});

test("AGENTS.md is not a plugin component path", () => {
  expect(namesInstructionFile("AGENTS.md")).toBe(true);
  expect(namesInstructionFile("./AGENTS.md")).toBe(true);
  expect(namesInstructionFile("CLAUDE.md")).toBe(true);
  expect(namesInstructionFile("./skills/")).toBe(false);
});

test("validator fails when a manifest omits skills", () => {
  const failures = inspectPluginManifest(
    {
      hooks: "./hooks/hooks.json",
      name: "engineering",
    },
    claudeAdapter,
    "plugins/engineering/.claude-plugin/plugin.json",
    "engineering",
  );

  expect(failures.some((failure) => failure.message.includes("skills"))).toBe(true);
});

test("validator accepts Claude's automatically loaded hooks", () => {
  const failures = inspectPluginManifest(
    {
      name: "hooks",
    },
    claudeAdapter,
    "plugins/hooks/.claude-plugin/plugin.json",
    "hooks",
  );

  expect(failures).toEqual([]);
});

test("validator rejects Claude's standard hooks path in the manifest", () => {
  const failures = inspectPluginManifest(
    {
      hooks: "./hooks/hooks.json",
      name: "hooks",
    },
    claudeAdapter,
    "plugins/hooks/.claude-plugin/plugin.json",
    "hooks",
  );

  expect(failures.some((failure) => failure.message.includes("automatically"))).toBe(true);
});

test("validator still requires Codex's hooks path", () => {
  const failures = inspectPluginManifest(
    {
      name: "hooks",
    },
    codexAdapter,
    "plugins/hooks/.codex-plugin/plugin.json",
    "hooks",
  );

  expect(failures.some((failure) => failure.message.includes("hooks"))).toBe(true);
});

test("validator accepts Antigravity native manifests and rejects forbidden component keys", () => {
  expect(
    inspectPluginManifest(
      { name: "engineering" },
      HARNESSES.antigravity,
      "plugins/engineering/.antigravity-plugin/plugin.json",
      "engineering",
    ),
  ).toEqual([]);

  expect(
    inspectPluginManifest(
      { name: "hooks" },
      HARNESSES.antigravity,
      "plugins/hooks/.antigravity-plugin/plugin.json",
      "hooks",
    ),
  ).toEqual([]);

  const badHooks = inspectPluginManifest(
    { hooks: "./hooks.json", name: "hooks", skills: "./skills/" },
    HARNESSES.antigravity,
    "plugins/hooks/.antigravity-plugin/plugin.json",
    "hooks",
  );

  expect(badHooks.some((failure) => failure.message.includes("root hooks.json"))).toBe(true);
  expect(badHooks.some((failure) => failure.message.includes("must not declare skills"))).toBe(
    true,
  );

  const badMcp = inspectPluginManifest(
    { mcpServers: "./mcp_config.json", name: "design-guide" },
    HARNESSES.antigravity,
    "plugins/design-guide/.antigravity-plugin/plugin.json",
    "design-guide",
  );

  expect(badMcp.some((failure) => failure.message.includes("root mcp_config.json"))).toBe(true);
});

test("validator reports AGENTS.md when it is listed as a component", () => {
  const failures = inspectPluginManifest(
    {
      hooks: "./hooks/hooks.json",
      name: "engineering",
      skills: "./AGENTS.md",
    },
    claudeAdapter,
    "plugins/engineering/.claude-plugin/plugin.json",
    "engineering",
  );

  expect(failures.some((failure) => /AGENTS\.md/i.test(failure.message))).toBe(true);
});
