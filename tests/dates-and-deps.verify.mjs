// Fechas, días hábiles y dependencias: lo que más duele si se rompe, porque las fechas
// calculadas se GUARDAN. Fechas de referencia: 2026-12-18 es viernes.
import assert from "node:assert/strict";
import { addDays, subtractDays, eventEndDate, durationFromRange, isBusinessDay } from "../utils/helpers.js";
import { useDependencyEngine } from "../composables/useDependencyEngine.js";

const ok = (m) => console.log("  ok ", m);
const HOL = new Set(["2026-12-25"]);   // viernes feriado

console.log("\nDías hábiles");
assert.equal(isBusinessDay("2026-12-18"), true);
assert.equal(isBusinessDay("2026-12-19"), false);
assert.equal(isBusinessDay("2026-12-25", HOL), false);
ok("vie hábil, sáb no, feriado no");
assert.equal(addDays("2026-12-18", 1, "business"), "2026-12-21");
assert.equal(addDays("2026-12-24", 1, "business", HOL), "2026-12-28");
assert.equal(subtractDays("2026-12-21", 1, "business"), "2026-12-18");
assert.equal(addDays("2026-12-18", 3), "2026-12-21");
ok("sumar/restar hábiles salta fin de semana y feriado; corridos no");

console.log("\nFin de un evento");
assert.equal(eventEndDate("2026-12-18", 1), "2026-12-18");
assert.equal(eventEndDate("2026-12-18", 3, "calendar"), "2026-12-20");
assert.equal(eventEndDate("2026-12-18", 3, "business"), "2026-12-22");
assert.equal(eventEndDate("2026-12-23", 3, "business", HOL), "2026-12-28");
assert.equal(eventEndDate("2026-12-19", 2, "business"), "2026-12-22");
ok("corridos, hábiles, con feriado y empezando en sábado");
assert.equal(durationFromRange("2026-12-18", "2026-12-22", "business"), 3);
assert.equal(durationFromRange("2026-12-18", "2026-12-20", "calendar"), 3);
ok("durationFromRange es la inversa");

console.log("\nMotor de dependencias");
{
  const { recalcProject, hasCircularDep } = useDependencyEngine();
  const proj = { events: [
    { id: "c", active: true, dateMode: "auto", date: "", duration: 1, durDayType: "business",
      dep: { active: true, eventId: "b", relation: "after", days: 1, anchor: "end" } },
    { id: "a", active: true, dateMode: "manual", date: "2026-12-18", duration: 3, durDayType: "business", dep: {} },
    { id: "b", active: true, dateMode: "auto", date: "", duration: 2, durDayType: "calendar",
      dep: { active: true, eventId: "a", relation: "same", days: 0, anchor: "start" } },
    { id: "d", active: true, dateMode: "auto", date: "", duration: 1,
      dep: { active: true, eventId: "zzz", relation: "after", days: 1 } },
    { id: "e", active: true, dateMode: "auto", date: "", duration: 1, durDayType: "business",
      dep: { active: true, eventId: "a", relation: "after", days: 1, anchor: "start" } },
  ] };
  recalcProject(proj, HOL);
  const by = Object.fromEntries(proj.events.map((e) => [e.id, e]));
  assert.equal(by.b.date, "2026-12-18");
  ok("'mismo día' que el inicio de A");
  // B: vie+2 corridos → termina sáb 19; C: 1 hábil después del fin → lun 21.
  assert.equal(by.c.date, "2026-12-21");
  ok("cadena A → B → C en orden aunque C esté primero en la lista");
  assert.equal(by.e.date, "2026-12-21");
  ok("1 hábil después de un viernes → lunes");
  assert.equal(by.d.dep.broken, true);
  ok("referencia inexistente → dependencia rota");
  assert.equal(hasCircularDep(proj, "a", "c"), true);
  assert.equal(hasCircularDep(proj, "d", "a"), false);
  ok("detecta ciclos");
}
console.log("\nTodo OK.\n");
