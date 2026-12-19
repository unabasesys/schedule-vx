// Nombres bilingües (pedido de Jorge, dic 2026): un nombre escrito en un idioma se ve
// igual en el otro mientras no tenga traducción propia.
import assert from "node:assert/strict";
import { eventDisplayName, eventNameFields } from "../utils/helpers.js";

const ok = (m) => console.log("  ok ", m);

assert.equal(eventDisplayName({ name: "Shoot Day 1", nameEN: "Nuevo evento" }, "en"), "Shoot Day 1");
assert.equal(eventDisplayName({ name: "Nuevo evento", nameEN: "Shoot Day 1" }, "es"), "Shoot Day 1");
ok("el marcador 'Nuevo evento' cae en el nombre escrito en el otro idioma");
assert.equal(eventDisplayName({ name: "Rodaje", nameEN: "Shoot" }, "en"), "Shoot");
assert.equal(eventDisplayName({ name: "Rodaje", nameEN: "" }, "en"), "Rodaje");
ok("traducción propia se respeta; vacío cae en el otro");

{
  const ev = { name: "Nuevo evento", nameEN: "New event" };
  const f = eventNameFields(ev, "Shoot Day 1", "es");
  assert.deepEqual(f, { name: "Shoot Day 1", nameEN: "Shoot Day 1", nameCustomized: true });
  ok("escribir en ES sobre un marcador copia al EN");
}
{
  const ev = { name: "Rodaje", nameEN: "Shoot" };
  const f = eventNameFields(ev, "Rodaje día 1", "es");
  assert.deepEqual(f, { name: "Rodaje día 1", nameCustomized: true });
  ok("con traducción propia, editar ES no toca el EN");
}
{
  const ev = { name: "Casting", nameEN: "Casting" };
  const f = eventNameFields(ev, "Casting final", "en");
  assert.equal(f.name, "Casting final");
  ok("si los dos eran iguales, siguen iguales");
}
console.log("\nTodo OK.\n");
