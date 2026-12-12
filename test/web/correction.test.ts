import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { ItemChange } from "../../src/core/item-corrections.ts";
import { centavos } from "../../src/core/money.ts";
import { defaultWorkWord } from "../../src/core/profile.ts";
import { largestAmount } from "../../src/core/reading.ts";
import {
  amountOf,
  dayOf,
  readCorrection,
  type Typed,
  typedFrom,
  typedOf,
  writtenAmount,
} from "../../src/web/correction-fields.ts";
import { correctionInside, correctionLines } from "../../src/web/correction-form.ts";
import { formatReais } from "../../src/web/format.ts";
import { contents, proposedItem } from "./support.ts";

// Reading the fields of the form that corrects a receipt's item, and drawing it. Every value here is invented.

const typed = (fields: Partial<Typed> = {}): Typed => ({
  job: "cozinha",
  amount: "480,00",
  day: "2026-01-14",
  description: "Brita 2 m³",
  ...fields,
});

describe("accept-correct-item: the amount is read as the pages write it, and nothing else", () => {
  it.each([
    ["1.234,56", 1_234_56],
    ["1234,56", 1_234_56],
    ["1234", 1_234_00],
    ["1.234", 1_234_00],
    ["R$ 1.234,56", 1_234_56],
    ["R$1234", 1_234_00],
    ["R$  1.234,56", 1_234_56],
    ["  480,00 ", 480_00],
    ["0,01", 1],
    ["12,50", 12_50],
    ["1.234.567,89", 1_234_567_89],
    ["12.345", 12_345_00],
    ["1.000.000.000", largestAmount],
  ])("reads %j as %i centavos", (text, value) => {
    expect(amountOf(text)).toEqual({ ok: true, value: centavos(value) });
  });

  it.each([
    "",
    " ",
    "0",
    "0,00",
    "-5",
    "x1234",
    "1234x",
    "1234.56",
    "1.2",
    "1.23",
    "1.2345",
    "12,5",
    "12,505",
    "1,234.56",
    ",50",
    "1.234.",
    "1 234",
    "US$ 5",
    "R$",
    "1.000.000.000,01",
    "99999999999999999999",
    "١٢٣",
  ])("refuses %j", (text) => {
    expect(amountOf(text)).toEqual({ ok: false, refusal: "amount" });
  });

  it("reads back every amount it writes, with or without R$, as the pages write it", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: largestAmount }), (value) => {
        const amount = centavos(value);

        expect(amountOf(writtenAmount(amount))).toEqual({ ok: true, value: amount });
        expect(amountOf(formatReais(amount))).toEqual({ ok: true, value: amount });
      }),
    );
  });

  it("writes an amount as the pages do, without R$", () => {
    expect(writtenAmount(centavos(1_234_56))).toBe("1.234,56");
    expect(writtenAmount(centavos(5))).toBe("0,05");
  });
});

describe("accept-correct-item: the day is a real day, or none", () => {
  it.each([
    ["2026-01-15", "2026-01-15"],
    [" 2026-01-15 ", "2026-01-15"],
    ["15/01/2026", "2026-01-15"],
    ["29/02/2024", "2024-02-29"],
    ["", undefined],
    ["   ", undefined],
  ])("reads %j as %j", (text, day) => {
    expect(dayOf(text)).toEqual({ ok: true, value: day });
  });

  it.each([
    "2026-02-30",
    "29/02/2026",
    "32/01/2026",
    "15/13/2026",
    "x15/01/2026",
    "15/01/2026x",
    "5/01/2026",
    "15/1/2026",
    "15/01/26",
    "2026-1-15",
    "15-01-2026",
    "amanhã",
  ])("refuses %j", (text) => {
    expect(dayOf(text)).toEqual({ ok: false, refusal: "day" });
  });
});

describe("accept-correct-item: the form's four fields are read together", () => {
  it("takes each field by its name, and nothing when one of them is missing", () => {
    const form = new URLSearchParams({ obra: "a", valor: "b", data: "c", descricao: "d" });
    form.append("obra", "second");

    expect(typedOf(form)).toEqual({ job: "a", amount: "b", day: "c", description: "d" });
    for (const name of ["obra", "valor", "data", "descricao"]) {
      const missing = new URLSearchParams(form);
      missing.delete(name);

      expect([name, typedOf(missing)]).toEqual([name, undefined]);
    }
  });

  it("reads the job and the description trimmed, each run of whitespace inside made one space", () => {
    expect(readCorrection(typed({ job: "  banheiro \t de\n cima ", description: " Areia   fina " }))).toEqual({
      ok: true,
      value: { job: "banheiro de cima", amount: centavos(480_00), day: "2026-01-14", description: "Areia fina" },
    });
    expect(readCorrection(typed({ day: "" }))).toMatchObject({ ok: true, value: { day: undefined } });
  });

  it("names each field that cannot be taken, in the order the form draws them", () => {
    expect(readCorrection(typed({ job: " " }))).toEqual({ ok: false, refusal: ["job"] });
    expect(readCorrection(typed({ amount: "quatro" }))).toEqual({ ok: false, refusal: ["amount"] });
    expect(readCorrection(typed({ day: "14/13/2026" }))).toEqual({ ok: false, refusal: ["day"] });
    expect(readCorrection(typed({ description: "\n" }))).toEqual({ ok: false, refusal: ["description"] });
    expect(readCorrection({ job: "", amount: "0", day: "x", description: "" })).toEqual({
      ok: false,
      refusal: ["job", "amount", "day", "description"],
    });
  });

  it("fills the fields with what an item says, and reads them back as it", () => {
    const item = proposedItem(contents.gravel, { amount: centavos(1_234_56) });
    const empty = proposedItem(contents.gravel, { day: undefined });

    expect(typedFrom(item)).toEqual({
      job: "cozinha",
      amount: "1.234,56",
      day: "2026-01-14",
      description: "Brita 2 m³",
    });
    expect(typedFrom(empty).day).toBe("");
    expect(readCorrection(typedFrom(item))).toEqual({
      ok: true,
      value: { job: item.job, amount: item.amount, day: item.day, description: item.description },
    });
  });
});

describe("accept-correct-item: the form", () => {
  const item = proposedItem(contents.gravel);

  it("draws each field under its label, filled with what the item says, and the jobs known once each as given", () => {
    const inside = correctionInside(item, undefined, ["área", "Banheiro", "cozinha"], defaultWorkWord);

    expect(inside).toBe(
      '<div class="field"><label for="obra">Obra</label><input class="input text" type="text" list="obras" required ' +
        'id="obra" name="obra" value="cozinha"><datalist id="obras"><option value="área"><option value="Banheiro">' +
        '<option value="cozinha"></datalist></div><div class="pair"><div class="field"><label for="valor">Valor (R$)' +
        '</label><input class="input" type="text" inputmode="decimal" required id="valor" name="valor" value="480,00">' +
        '</div><div class="field"><label for="data">Data</label><input class="input" type="date" id="data" ' +
        'name="data" value="2026-01-14"></div></div><div class="field"><label for="descricao">Descrição</label><input ' +
        'class="input text" type="text" maxlength="200" required id="descricao" name="descricao" value="Brita 2 m³">' +
        '</div><button class="btn primary" name="acao" value="corrigir">Confirmar com as correções</button>',
    );
    expect(inside).not.toContain("placeholder");
  });

  it("holds what was typed, marking each field that cannot be taken with the line that says why under it", () => {
    const sent = { job: " ", amount: "4,8", day: "14/13/2026", description: `"><b>` };
    const one = correctionInside(item, { typed: sent, faults: ["amount"] }, [], defaultWorkWord);
    const all = correctionInside(
      item,
      { typed: sent, faults: ["job", "amount", "day", "description"] },
      [],
      defaultWorkWord,
    );

    expect(one).toContain('id="obra" name="obra" value=" "><datalist id="obras"></datalist></div>');
    expect(one).toContain(
      'id="valor" name="valor" value="4,8" aria-invalid="true" aria-describedby="valor-erro"><p class="field-error" ' +
        'id="valor-erro">Escreva o valor como 1.234,56.</p></div>',
    );
    expect(one).toContain('id="descricao" name="descricao" value="&quot;&gt;&lt;b&gt;"></div>');
    expect(one.match(/field-error/g)?.length).toBe(1);
    expect(all).toContain(
      'aria-describedby="obra-erro"><datalist id="obras"></datalist><p class="field-error" id="obra-erro">Diga a ' +
        "obra.</p></div>",
    );
    expect(all).toContain('<p class="field-error" id="data-erro">Escreva a data como dd/mm/aaaa.</p>');
    expect(all).toContain('<p class="field-error" id="descricao-erro">Diga o que é.</p>');
    expect(all.match(/aria-invalid="true"/g)?.length).toBe(4);
  });
});

describe("accept-corrected-shown: what a correction changed, one line per field", () => {
  it("words each field, what was proposed and what was recorded", () => {
    const changes: readonly ItemChange[] = [
      { field: "job", was: "cozinha", now: "<i>banheiro</i>" },
      { field: "amount", was: centavos(480_00), now: centavos(490_00) },
      { field: "day", was: "2026-01-14", now: "2026-01-15" },
      { field: "description", was: "Brita", now: "Brita 1" },
    ];
    const amt = (reais: string) => `<span class="amt"><span class="cur">R$ </span>${reais}</span>`;

    expect(correctionLines(changes, defaultWorkWord)).toBe(
      '<ul class="corrections"><li>Obra: cozinha → &lt;i&gt;banheiro&lt;/i&gt;</li>' +
        `<li>Valor: ${amt("480,00")} → ${amt("490,00")}</li><li>Data: 14/01/2026 → 15/01/2026</li>` +
        "<li>Descrição: Brita → Brita 1</li></ul>",
    );
  });

  it("says when there was no day or is none, and nothing when nothing changed", () => {
    expect(correctionLines([{ field: "day", was: undefined, now: "2026-01-15" }], defaultWorkWord)).toBe(
      '<ul class="corrections"><li>Data: sem data → 15/01/2026</li></ul>',
    );
    expect(correctionLines([{ field: "day", was: "2026-01-14", now: undefined }], defaultWorkWord)).toBe(
      '<ul class="corrections"><li>Data: 14/01/2026 → sem data</li></ul>',
    );
    expect(correctionLines([{ field: "description", was: "<b>", now: "&" }], defaultWorkWord)).toBe(
      '<ul class="corrections"><li>Descrição: &lt;b&gt; → &amp;</li></ul>',
    );
    expect(correctionLines([], defaultWorkWord)).toBe("");
  });
});
