// Resuelve los imports `~/…` de Nuxt (y sin extensión) para correr utils/composables con
// node puro en las pruebas. Solo lo usa tests/run-all.mjs; no entra al build.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("~/")) {
    let p = path.join(root, specifier.slice(2));
    if (!path.extname(p) && existsSync(p + ".js")) p += ".js";
    return next(pathToFileURL(p).href, context);
  }
  return next(specifier, context);
}
