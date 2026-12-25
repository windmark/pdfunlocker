import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Relative, so one build works on GitHub Pages (/pdfunlocker/) and in the Docker image (/).
  base: "./",
  plugins: [react(), tailwindcss()],
  // mupdf uses top-level await and loads its wasm relative to its own file.
  build: { target: "esnext" },
  optimizeDeps: { exclude: ["mupdf"] },
  worker: { format: "es" },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
  },
});
