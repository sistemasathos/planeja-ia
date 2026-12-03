// Lista de inclusão do manifesto embutido no navegador.
// O código e as migrações ficam no Git. O ZIP administrativo leva tabelas
// pela função system-export, não uma cópia do repositório.
export const ALLOWED_PROJECT_FILES: readonly string[] = [];

const BLOCKED_DIRECTORIES = new Set([
  ".git",
  ".workspace",
  "database",
  "dist",
  "electron-release",
  "node_modules",
]);

const BLOCKED_EXTENSIONS = [
  ".backup",
  ".csv",
  ".dump",
  ".env",
  ".key",
  ".pem",
  ".p12",
  ".sqlite",
  ".xls",
  ".xlsm",
  ".xlsx",
  ".zip",
];

export function isForbiddenProjectPath(relativePath: string): boolean {
  const normalized = String(relativePath ?? "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..")) return true;
  const parts = normalized.split("/");
  const base = parts[parts.length - 1] ?? "";
  const lower = base.toLowerCase();
  if (parts.some((part) => BLOCKED_DIRECTORIES.has(part))) return true;
  if (lower === ".env" || lower.startsWith(".env")) return true;
  if (lower.endsWith(".local")) return true;
  return BLOCKED_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

export function buildProjectManifest(
  allowlist: readonly string[],
  readFile: (relativePath: string) => Buffer,
) {
  const entries = [];
  for (const relativePath of allowlist) {
    if (isForbiddenProjectPath(relativePath)) {
      throw new Error(`arquivo proibido no manifesto: ${relativePath}`);
    }
    const content = readFile(relativePath);
    entries.push({
      path: relativePath,
      encoding: "base64" as const,
      content: content.toString("base64"),
      size: content.byteLength,
    });
  }
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}
