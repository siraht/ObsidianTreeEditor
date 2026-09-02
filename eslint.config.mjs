import { defineConfig } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";
import tseslint from "typescript-eslint";

export default defineConfig([
  {
    ignores: [
      "dist/**",
      "coverage/**",
      "node_modules/**",
      "examples/**",
      "qa/**",
      "scripts/**",
      "test/**",
      "**/*.test.ts",
      "vite.config.ts",
    ],
  },
  ...obsidianmd.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { project: "./tsconfig.json" },
    },
  },
  {
    files: ["src/main.ts", "src/task-canvas-view.tsx"],
    rules: {
      // Several placeholders are case-sensitive frontmatter and formula examples.
      "obsidianmd/ui/sentence-case": "off",
    },
  },
]);
