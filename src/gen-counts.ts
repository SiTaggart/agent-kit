import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathExists, readText } from "./fs";

const START = "<!-- counts:start -->";

const END = "<!-- counts:end -->";

interface PluginSkillCount {
  count: number;
  plugin: string;
}

export async function count(repoRoot: string): Promise<Array<PluginSkillCount>> {
  const pluginsDir = path.join(repoRoot, "plugins");
  const entries = await readdir(pluginsDir, { withFileTypes: true });
  const counts: Array<PluginSkillCount> = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const skillsDir = path.join(pluginsDir, entry.name, "skills");
    let skillCount = 0;

    if (await pathExists(skillsDir)) {
      const skills = await readdir(skillsDir, { withFileTypes: true });

      for (const skill of skills) {
        if (!skill.isDirectory()) {
          continue;
        }

        if (await pathExists(path.join(skillsDir, skill.name, "SKILL.md"))) {
          skillCount += 1;
        }
      }
    }

    counts.push({ count: skillCount, plugin: entry.name });
  }

  counts.sort((left, right) => left.plugin.localeCompare(right.plugin));

  return counts;
}

export function render(counts: ReadonlyArray<PluginSkillCount>): string {
  const lines = counts.map((row) => {
    const noun = row.count === 1 ? "skill" : "skills";

    return `- ${row.plugin}: ${row.count} ${noun}`;
  });

  return `${START}\n${lines.join("\n")}\n${END}`;
}

export function replace(readme: string, block: string): string {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);

  if (start < 0 || end < start) {
    throw new Error(`README is missing ${START} and ${END}.`);
  }

  return `${readme.slice(0, start)}${block}${readme.slice(end + END.length)}`;
}

export async function run(root: string, options: { check: boolean }): Promise<number> {
  const readmePath = path.join(root, "README.md");
  const current = await readText(readmePath);
  const next = replace(current, render(await count(root)));

  if (next === current) {
    return 0;
  }

  if (options.check) {
    process.stderr.write(
      "README skill counts differ from plugins/*/skills/*/SKILL.md. Run bun run gen:counts.\n",
    );

    return 1;
  }

  await writeFile(readmePath, next);

  return 0;
}

async function main(): Promise<void> {
  const code = await run(path.resolve(import.meta.dir, ".."), {
    check: process.argv.includes("--check"),
  });

  process.exitCode = code;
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
