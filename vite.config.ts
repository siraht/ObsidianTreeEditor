import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  test: {
    setupFiles: ["test/setup.mjs"],
  },
  build: {
    emptyOutDir: true,
    lib: {
      entry: "src/main.ts",
      formats: ["cjs"],
      fileName: () => "main.js"
    },
    outDir: "dist",
    rollupOptions: {
      external: ["obsidian", "@codemirror/state", "@codemirror/view"]
    },
    sourcemap: true,
    target: "es2023"
  }
});
