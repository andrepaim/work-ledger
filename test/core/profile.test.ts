import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  capitalised,
  defaultProfile,
  defaultWorkWord,
  type WorkForm,
  type WorkWord,
  wellFormedWork,
  wordOf,
  workPresets,
  workSaid,
  workWordOf,
} from "../../src/core/profile.ts";
import { wellFormedWorkWord } from "./profile-support.ts";

// The words a business may call a piece of work, invented or among those offered.

const service: WorkWord = { singular: "serviço", plural: "serviços", gender: "m" };

describe("accept-work-word: a word is the business's own, read from what was typed and kept in lower case", () => {
  it.each<[string, string]>([
    ["obra", "obra"],
    ["Obra", "obra"],
    ["  ENCOMENDA  ", "encomenda"],
    ["pedido   de\tcliente", "pedido de cliente"],
    ["meio-período", "meio-período"],
    ["Ação", "ação"],
    ["a", "a"],
    ["x".repeat(30), "x".repeat(30)],
    [` ${"x".repeat(30)} `, "x".repeat(30)],
    ["-obra", "-obra"],
    ["aula-", "aula-"],
    ["cà", "cà"],
  ])("reads %j as %j", (typed, kept) => {
    expect(wordOf(typed)).toBe(kept);
  });

  it.each<[string, string]>([
    ["empty", ""],
    ["blank", "   "],
    ["of 31 characters", "x".repeat(31)],
    ["of 31 characters once composed and trimmed", ` ${"x".repeat(30)}y `],
    ["with a digit at the end", "obra1"],
    ["with a digit at the start", "1obra"],
    ["with a mark", "obra!"],
    ["with an apostrophe", "pé-d'água"],
    ["of hyphens only", "-"],
    ["of a hyphen and spaces", " - - "],
  ])("refuses a word %s", (_what, typed) => {
    expect(wordOf(typed)).toBeUndefined();
  });

  it("reads a word whose letters are composed only once, counting each composed letter once", () => {
    expect(wordOf(`${"é".repeat(30)}`)).toBe("é".repeat(30));
  });

  it("takes the word, the word for many and the gender, each as read", () => {
    expect(workWordOf({ singular: " Serviço ", plural: "SERVIÇOS", gender: "m" })).toEqual({
      ok: true,
      value: service,
    });
    expect(workWordOf({ singular: "turma", plural: "turmas", gender: "f" })).toEqual({
      ok: true,
      value: { singular: "turma", plural: "turmas", gender: "f" },
    });
  });

  it.each<[string, { singular: string; plural: string; gender: string | undefined }, readonly string[]]>([
    ["a blank word for one", { singular: " ", plural: "obras", gender: "f" }, ["singular"]],
    ["a malformed word for many", { singular: "obra", plural: "obras!", gender: "m" }, ["plural"]],
    ["no gender", { singular: "obra", plural: "obras", gender: undefined }, ["gender"]],
    ["a gender that is neither", { singular: "obra", plural: "obras", gender: "x" }, ["gender"]],
    ["nothing right", { singular: "", plural: "", gender: "" }, ["singular", "plural", "gender"]],
  ])("refuses %s, naming every part at fault in order", (_what, typed, faults) => {
    expect(workWordOf(typed)).toEqual({ ok: false, refusal: faults });
  });

  it("holds a word well formed only as it is kept", () => {
    expect(wellFormedWork(service)).toBe(true);
    expect(wellFormedWork({ ...service, singular: "Serviço" })).toBe(false);
    expect(wellFormedWork({ ...service, plural: "serviços " })).toBe(false);
    expect(wellFormedWork({ ...service, plural: "" })).toBe(false);
  });

  it("holds every word it reads well formed, and reads a kept word as itself", () => {
    fc.assert(
      fc.property(wellFormedWorkWord(), (word) => {
        expect(wellFormedWork(word)).toBe(true);
        expect(workWordOf(word)).toEqual({ ok: true, value: word });
      }),
    );
  });
});

describe("accept-work-word: the default and the words offered", () => {
  it("calls a piece of work an obra until the business chooses, feminine", () => {
    expect(defaultWorkWord).toEqual({ singular: "obra", plural: "obras", gender: "f" });
    expect(defaultProfile).toEqual({ work: defaultWorkWord });
  });

  it("offers seven words, each under its label, in order, the default first, each well formed", () => {
    expect(workPresets).toEqual([
      { label: "Obras e reformas", word: { singular: "obra", plural: "obras", gender: "f" } },
      { label: "Encomendas", word: { singular: "encomenda", plural: "encomendas", gender: "f" } },
      { label: "Atendimentos", word: { singular: "atendimento", plural: "atendimentos", gender: "m" } },
      { label: "Serviços", word: { singular: "serviço", plural: "serviços", gender: "m" } },
      { label: "Projetos", word: { singular: "projeto", plural: "projetos", gender: "m" } },
      { label: "Turmas e aulas", word: { singular: "turma", plural: "turmas", gender: "f" } },
      { label: "Pedidos de clientes", word: { singular: "pedido", plural: "pedidos", gender: "m" } },
    ]);
    expect(workPresets.every(({ word }) => wellFormedWork(word))).toBe(true);
  });
});

describe("accept-work-word: the forms a sentence needs agree with the word's gender", () => {
  it.each<[WorkForm, string, string]>([
    ["the", "a obra", "o serviço"],
    ["in-the", "na obra", "no serviço"],
    ["of-this", "desta obra", "deste serviço"],
    ["in-this", "nesta obra", "neste serviço"],
    ["a", "uma obra", "um serviço"],
    ["none", "nenhuma obra", "nenhum serviço"],
    ["this", "esta obra", "este serviço"],
    ["several", "várias obras", "vários serviços"],
  ])("says %s as %j of a feminine word and %j of a masculine one", (form, feminine, masculine) => {
    expect(workSaid(defaultWorkWord, form)).toBe(feminine);
    expect(workSaid(service, form)).toBe(masculine);
  });

  it.each<[string, string]>([
    ["obras", "Obras"],
    ["serviço", "Serviço"],
    ["ótica", "Ótica"],
    ["nenhum pedido de cliente", "Nenhum pedido de cliente"],
    ["", ""],
  ])("writes %j at the start of a title or a sentence as %j", (text, written) => {
    expect(capitalised(text)).toBe(written);
  });
});
