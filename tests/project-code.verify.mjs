// Código del calendario para el link combinado de Google Calendar (máx. 3 caracteres).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { normProjectCode, suggestProjectCode, projectCode } from "../utils/helpers.js";

const ok = (m) => console.log("  ok ", m);
const casos = [
  [{ client: "Wendy's", name: "Wendys 2027" }, "W27"],
  [{ client: "Valspar", name: "Spring" }, "VAL"],
  [{ client: "", name: "Miami" }, "MIA"],
  [{ client: "Ñandú", name: "Rodaje" }, "NAN"],
  [{ client: "", name: "2027" }, "227"],
  [{}, "CAL"],
];
for (const [p, esperado] of casos) assert.equal(suggestProjectCode(p), esperado, JSON.stringify(p));
ok("sugerencias: Wendy's 2027 → W27, Valspar → VAL, Miami → MIA");

assert.equal(normProjectCode(" w-27x "), "W27");
assert.equal(normProjectCode("é1"), "E1");
assert.equal(projectCode({ code: "", client: "Valspar" }), "VAL");
assert.equal(projectCode({ code: "abc", client: "Valspar" }), "ABC");
ok("normalización y código efectivo (guardado o sugerido)");

// Gemelo del back: el feed usa la sugerencia cuando no hay código guardado, así que
// tiene que dar lo mismo que muestra la pantalla.
const back = new URL("../../back/helpers/ical.js", import.meta.url);
if (existsSync(back)) {
  const { suggestCode, normCode } = await import(back.href);
  for (const [p] of casos) assert.equal(suggestCode(p), suggestProjectCode(p), "back y front: " + JSON.stringify(p));
  for (const s of [" w-27x ", "é1", "ñu", "ABCD"]) assert.equal(normCode(s), normProjectCode(s));
  ok("misma regla que el back");
}
