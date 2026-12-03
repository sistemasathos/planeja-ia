import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import fs from "fs";
import path from "path";
import { ALLOWED_PROJECT_FILES, buildProjectManifest } from "./scripts/project-manifest.mjs";

const projectRoot = path.resolve(process.cwd());
const packageJsonPath = path.join(projectRoot, "package.json");

function readJsonFile(filePath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as Record<
    string,
    unknown
  >;
}

const packageJson = readJsonFile(packageJsonPath);
const appVersion = String(packageJson.version ?? "0.0.0");

const projectFileManifest = buildProjectManifest(ALLOWED_PROJECT_FILES, (relativePath) =>
  fs.readFileSync(path.join(projectRoot, relativePath)),
);

// Domínio próprio na raiz: VITE_BASE_PATH=/ no CI. Em project site sem domínio, use /planeja-ia/.
const base = process.env.VITE_BASE_PATH || "/";

export default defineConfig({
  base,
  worker: {
    format: "es",
  },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __EXT_VERSION__: JSON.stringify(appVersion),
    __PROJECT_FILE_MANIFEST__: JSON.stringify(projectFileManifest),
  },
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
  ],
  server: {
    port: 3000,
  },
});
