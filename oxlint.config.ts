import { defineConfig } from "@sitaggart/lint-config/oxlint";

export default defineConfig({
  overrides: [
    {
      env: { node: true },
      files: ["plugins/engineering/skills/onboarding/scripts/inventory.mjs"],
    },
    {
      env: { browser: true },
      files: ["plugins/git/skills/pr-review-canvas/renderer.js"],
    },
  ],
});
