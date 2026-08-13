import { defineConfig } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";
import tseslint from "typescript-eslint";

export default defineConfig([
  {
    ignores: [
      "dist/**",
      "coverage/**",
      "node_modules/**",
      "scripts/**",
      "**/*.test.ts",
      "vite.config.ts",
    ],
  },
  ...obsidianmd.configs.recommended,
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { project: "./tsconfig.json" },
    },
  },
  {
    files: ["src/editor-extension.ts"],
    rules: {
      // CodeMirror widgets receive the owner Document explicitly so controls are
      // created in the correct document when an editor is moved to a pop-out.
      "obsidianmd/prefer-create-el": "off",
    },
  },
  {
    files: ["src/main.ts"],
    rules: {
      // Several placeholders are case-sensitive frontmatter and formula examples.
      "obsidianmd/ui/sentence-case": "off",
    },
  },
]);
