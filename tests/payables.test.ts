import test from "node:test";
import assert from "node:assert/strict";
import { summarizePayables } from "../src/lib/payables";
const today = "2026-12-19";
test("sem despesas cadastradas, nenhum valor a pagar nem atrasos", () => {
  assert.deepEqual(summarizePayables([], today), { todayTotal: 0, todayCount: 0, overdueTotal: 0, overdueCount: 0, next: undefined });
});
test("despesas pagas, canceladas e sem status não contam", () => {
  const result = summarizePayables(["pago", "cancelado", "cancelada", undefined].map(status => ({ data_vencimento: today, valor: 320, status })), today);
  assert.equal(result.todayTotal, 0); assert.equal(result.overdueCount, 0);
});
test("somente vencimentos pendentes de hoje integram o valor de hoje; atrasos são separados", () => {
  const result = summarizePayables([
    { status: "pendente", data_vencimento: today, valor: 100 },
    { status: "pendente", vencimento: today + "T00:00:00.000Z", valor: "50" },
    { status: "pendente", data_vencimento: "2026-12-18", valor: 274.05 },
    { status: "pendente", data_vencimento: "2026-12-23", valor: 90 },
    { status: "pendente", data_vencimento: "2026-12-21", valor: 40 },
    { status: "pago", data_vencimento: today, valor: 320 }
  ], today);
  assert.deepEqual(result, { todayTotal: 150, todayCount: 2, overdueTotal: 274.05, overdueCount: 1, next: { date: "2026-12-21", amount: 40 } });
});
