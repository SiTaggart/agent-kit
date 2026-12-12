import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { makeTempRoot, removeTempRoot, writeText } from "./helpers";

const script = path.resolve(
  import.meta.dir,
  "../plugins/engineering/skills/onboarding/scripts/inventory.mjs",
);

test("jest plus Playwright reports Jest", async () => {
  const repo = await makeTempRoot("inventory-jest-playwright-");

  try {
    await writeText(
      path.join(repo, "package.json"),
      `${JSON.stringify({
        devDependencies: {
          "@playwright/test": "1.40.0",
          jest: "29.0.0",
        },
      })}\n`,
    );

    const result = spawnSync(process.execPath, [script, "--root", repo], { encoding: "utf8" });

    expect(result.status, result.stderr).toBe(0);

    const inventory: { testFramework: string | null } = JSON.parse(result.stdout);

    expect(inventory.testFramework).toBe("Jest");
  } finally {
    await removeTempRoot(repo);
  }
});
