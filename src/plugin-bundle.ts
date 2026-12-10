export const MARKETPLACE_ID = "agent-kit";
const SHARED_PLUGIN_IDS = ["engineering", "git", "knowledge", "hooks", "design-guide"] as const;
export const PLUGIN_IDS = [...SHARED_PLUGIN_IDS, "p3stack", "lox"] as const;
export type PluginId = typeof PLUGIN_IDS[number];
export type ManifestKind = "cursor-plugin" | "claude-plugin" | "codex-plugin" | "antigravity-plugin";

export interface HarnessAdapter {
  readonly kind: ManifestKind;
  readonly manifestPath: string;
  readonly marketplacePath?: string;
  readonly hooksPath: string;
  readonly pluginIds: readonly PluginId[];
}

const CURSOR_ADAPTER = {
  kind: "cursor-plugin" as const,
  manifestPath: ".cursor-plugin/plugin.json",
  marketplacePath: ".cursor-plugin/marketplace.json",
  hooksPath: "hooks/cursor.json",
  pluginIds: SHARED_PLUGIN_IDS,
} satisfies HarnessAdapter;

export const HARNESSES = {
  cursor: CURSOR_ADAPTER,
  claude: {
    kind: "claude-plugin",
    manifestPath: ".claude-plugin/plugin.json",
    marketplacePath: ".claude-plugin/marketplace.json",
    hooksPath: "hooks/hooks.json",
    pluginIds: PLUGIN_IDS,
  },
  codex: {
    kind: "codex-plugin",
    manifestPath: ".codex-plugin/plugin.json",
    marketplacePath: ".agents/plugins/marketplace.json",
    hooksPath: "hooks/hooks.json",
    pluginIds: PLUGIN_IDS,
  },
  antigravity: {
    kind: "antigravity-plugin",
    manifestPath: ".antigravity-plugin/plugin.json",
    hooksPath: "hooks.json",
    pluginIds: PLUGIN_IDS,
  },
  grok: CURSOR_ADAPTER,
} satisfies Record<string, HarnessAdapter>;

export const RETIRED_PATHS = [
  "plugins/marketplace.json", "skills-lock.json", ".skill-lock.json",
  "skills", "hooks", "plugins/agent-kit",
  ".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".cursor-plugin/plugin.json",
  ".antigravity-plugin/plugin.json",
];
