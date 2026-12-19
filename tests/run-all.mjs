// Pruebas del front (lógica pura: fechas, dependencias, nombres bilingües):   pnpm test
// Cada *.verify.mjs corre con node, sin navegador ni servidor.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith(".verify.mjs")).sort();
const failed = [];
for (const f of files) {
  const r = spawnSync(process.execPath, ["--import", path.join(dir, "register.mjs"), path.join(dir, f)], { encoding: "utf8" });
  if (r.status === 0) console.log(`OK    ${f}`);
  else { failed.push(f); console.log(`FALLA ${f}\n${(r.stdout + r.stderr).split("\n").slice(-15).join("\n")}`); }
}
console.log(`\n${files.length - failed.length}/${files.length} OK`);
process.exit(failed.length ? 1 : 0);
