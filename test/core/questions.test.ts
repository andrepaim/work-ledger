import { describe, expect, it } from "vitest";
import { periodFor, type Question, readLocally } from "../../src/core/questions.ts";

const base: Question = { what: "movimentos", who: "", job: "", about: "", when: "total" };

describe("accept-read-question: the offline reader accepts familiar Portuguese questions and never invents a filter", () => {
  it.each<[string, Partial<Question>]>([
    ["Quanto a Marina pagou esta semana?", { what: "recebido", who: "marina", when: "semana" }],
    ["Quanto o João pagou?", { what: "recebido", who: "joao" }],
    ["Quanto entrou hoje?", { what: "recebido", when: "dia" }],
    ["Quanto entrou este mês?", { what: "recebido", when: "mes" }],
    ["  QUANTO    RECEBI de Marina   ", { what: "recebido", who: "marina" }],
    ["Quanto recebi no total?", { what: "recebido" }],
    ["Quanto eu paguei ao Depósito Central em janeiro?", { what: "pago", who: "deposito central", when: "janeiro" }],
    ["Quanto paguei à Letícia este mês?", { what: "pago", who: "leticia", when: "mes" }],
    ["Quanto saiu nos últimos 15 dias?", { what: "pago", when: "15dias" }],
    ["Quanto gastei?", { what: "pago" }],
    ["Quanto paguei no Posto Rota?", { what: "pago", who: "posto rota" }],
    ["Quem me deve?", { what: "receber" }],
    ["Quem ainda não pagou?", { what: "receber" }],
    ["Quem não pagou janeiro?", { what: "receber", when: "janeiro" }],
    ["Quanto devo para a Distribuidora Doce Lar?", { what: "pagar", who: "distribuidora doce lar" }],
    ["Quanto devo no Posto Rota?", { what: "pagar", who: "posto rota" }],
    ["Quanto devo?", { what: "pagar" }],
    ["O que foi dito sobre o frete?", { what: "conversa", about: "frete" }],
    ["O que foi dito sobre a reforma?", { what: "conversa", about: "reforma" }],
    ["O que foi dito sobre materiais em março?", { what: "conversa", about: "materiais", when: "marco" }],
    ["Movimentos?", {}],
    ["O que foi dito sobre quanto eu paguei?", { what: "conversa", about: "quanto eu paguei" }],
    ["Movimentos com Ahoje?", { who: "ahoje" }],
    ["Movimentos com Jorge?", { who: "jorge" }],
    ["Quanto devo a Letícia?", { what: "pagar", who: "leticia" }],
    ["Quanto paguei ao mercado?", { what: "pago", who: "mercado" }],
    ["Quanto paguei?", { what: "pago" }],
    ["Quanto recebi?", { what: "recebido" }],
    ["Movimentos com a Marina?", { who: "marina" }],
  ])("reads %s", (question, expected) => expect(readLocally(question)).toEqual({ ...base, ...expected }));

  it.each([
    "",
    "??",
    "Quanto entrou ontem?",
    "Qual é o lucro?",
    "Quanto a Marina pagou amanhã?",
    "X Quem me deve?",
    "X Quanto a Vera pagou?",
    "Quanto? entrou",
    "Pague o fornecedor",
    "Quanto devo a?",
    "Convide Marina para o café",
  ])("declines %s", (question) => expect(readLocally(question)).toBeUndefined());
});

describe("accept-question-period: a named month means the whole month in the year shown and presets agree with Dinheiro", () => {
  it.each<[Question["when"], string, string]>([
    ["dia", "2024-04-18", "2024-04-18"],
    ["semana", "2024-04-15", "2024-04-18"],
    ["15dias", "2024-04-04", "2024-04-18"],
    ["mes", "2024-04-01", "2024-04-18"],
    ["janeiro", "2024-01-01", "2024-01-31"],
    ["fevereiro", "2024-02-01", "2024-02-29"],
    ["marco", "2024-03-01", "2024-03-31"],
    ["abril", "2024-04-01", "2024-04-30"],
    ["maio", "2024-05-01", "2024-05-31"],
    ["junho", "2024-06-01", "2024-06-30"],
    ["julho", "2024-07-01", "2024-07-31"],
    ["agosto", "2024-08-01", "2024-08-31"],
    ["setembro", "2024-09-01", "2024-09-30"],
    ["outubro", "2024-10-01", "2024-10-31"],
    ["novembro", "2024-11-01", "2024-11-30"],
    ["dezembro", "2024-12-01", "2024-12-31"],
  ])("reads %s", (when, from, to) => expect(periodFor(when, "2024-04-18")).toEqual({ from, to }));
  it("finishes a short February", () => expect(periodFor("fevereiro", "2025-04-18")?.to).toBe("2025-02-28"));
  it("does not limit a total", () => expect(periodFor("total", "2026-12-01")).toBeUndefined());
});
