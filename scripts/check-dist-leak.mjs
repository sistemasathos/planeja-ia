import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const dist = path.resolve("dist");
const needles = [
  "CONTRATO GENEROS - BOM JESUS 2.xlsx",
  "BOM JESUS 2",
  "database-backup.json",
  "vps-worker/.env",
  "SHARED_SECRET=",
  "M2A_PASSWORD=",
];

function filesIn(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesIn(absolute));
    else if (entry.isFile()) found.push(absolute);
  }
  return found;
}

const files = filesIn(dist);
const packaged = files.filter((file) => /\.(xlsx|xls|env|zip|sql|pem)$/i.test(file));
if (packaged.length) {
  console.error(packaged.join("\n"));
  process.exit(1);
}

for (const file of files) {
  if (!/\.(js|css|html|txt|json|map)$/i.test(file)) continue;
  if (statSync(file).size > 5_000_000) continue;
  const text = readFileSync(file, "utf8");
  for (const needle of needles) {
    if (text.includes(needle)) {
      console.error(`${path.relative(dist, file)} contem ${needle}`);
      process.exit(1);
    }
  }
}

console.log(`dist sem arquivo operacional: ${files.length} arquivos`);
