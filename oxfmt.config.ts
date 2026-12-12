import config from "@sitaggart/lint-config/oxfmt";

export default {
  ...config,
  ignorePatterns: [...config.ignorePatterns, "**/*.md"],
};
