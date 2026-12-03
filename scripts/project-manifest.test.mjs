import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALLOWED_PROJECT_FILES,
  buildProjectManifest,
  isForbiddenProjectPath,
} from "./project-manifest.mjs";

const forbidden = [
  "CONTRATO GENEROS - BOM JESUS 2.xlsx",
  ".env",
  ".env.local",
  "vps-worker/.env",
  "database/database-backup.json",
  "database/groups/base.json",
  "node_modules/leftpad/index.js",
  "dist/index.html",
  "segredo.pem",
  "backup.zip",
  "../src/main.tsx",
];

test("a lista embutida no navegador nao inclui arquivo proibido", () => {
  for (const path of ALLOWED_PROJECT_FILES) {
    assert.equal(isForbiddenProjectPath(path), false, path);
  }
  assert.deepEqual(ALLOWED_PROJECT_FILES, []);
});

test("nome ou extensao proibida nao entra no manifesto", () => {
  for (const path of forbidden) {
    assert.equal(isForbiddenProjectPath(path), true, path);
    assert.throws(
      () => buildProjectManifest([path], () => Buffer.from("x")),
      /arquivo proibido/,
    );
  }
});

test("um arquivo explicitamente permitido e inofensivo pode entrar", () => {
  const manifest = buildProjectManifest(["docs/architecture/overview.md"], () => Buffer.from("ok"));
  assert.equal(manifest.length, 1);
  assert.equal(manifest[0].path, "docs/architecture/overview.md");
  assert.equal(manifest[0].encoding, "base64");
});
