import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import {
  arithmeticOf,
  checkedReading,
  type Draft,
  largestAmount,
  longestDescription,
  longestExcerpt,
  longestName,
  mostItems,
  mostRemarks,
  type Reading,
  readingOf,
} from "../../src/core/reading.ts";
import { absent, printed, receipt, someDraft, unreadable } from "./reading-support.ts";
import { accepted } from "./support.ts";

const read = <Value>(value: Value, excerpt = "Invented excerpt") => ({ state: "read", value, excerpt }) as const;
const item = (amount: number) => ({ description: "Item inventado", amount, excerpt: "Item inventado" });
const withItems = (total: Draft["total"], amounts: readonly number[]): Draft => ({
  ...receipt,
  total,
  items: amounts.map(item),
});
const refusedAt = (field: string) => ({ ok: false, refusal: { problem: "not-well-formed", field } });

describe("accept-reading-fields: a reading gives each field read with its excerpt, or marked absent or unreadable", () => {
  it("reads the invented receipt into its kind, total, date, parties and items, with the tax number as its digits", () => {
    expect(checkedReading(receipt)).toEqual({
      ok: true,
      value: {
        kind: { state: "read", value: "receipt", excerpt: "CUPOM NÃO FISCAL" },
        total: { state: "read", value: 48000, excerpt: "TOTAL R$ 480,00" },
        date: { state: "read", value: "2026-01-14", excerpt: "Data: 14/01/2026 09:42" },
        receiver: {
          name: { state: "read", value: "Depósito Exemplo Ltda", excerpt: "Depósito Exemplo Ltda" },
          taxNumber: { state: "read", value: "00000000000000", excerpt: "CNPJ 00.000.000/0000-00 (fictício)" },
        },
        payer: { name: { state: "absent" }, taxNumber: { state: "absent" } },
        items: [{ description: "Brita 2 m³", amount: 48000, excerpt: "Brita 2 m³ 4 x 120,00 480,00" }],
        remarks: [],
      },
    });
  });

  it("keeps a field the document does not say as absent, and one it cannot be read from as unreadable", () => {
    const blurred: Draft = {
      kind: unreadable,
      total: unreadable,
      date: absent,
      receiver: { name: unreadable, taxNumber: unreadable },
      payer: { name: absent, taxNumber: unreadable },
      items: [],
      remarks: [],
    };

    expect(checkedReading(blurred)).toEqual({ ok: true, value: blurred });
  });

  it("keeps a CPF of 11 digits, removing dots, dashes, slashes and spaces, and the excerpt as it is written", () => {
    const payer = { name: read("Fulana Exemplo"), taxNumber: read(" 000.111 222/3-3 ", " CPF  000.111 222/3-3 ") };
    const reading = checkedReading({ ...receipt, payer });

    expect(reading.ok && reading.value.payer).toEqual({
      name: read("Fulana Exemplo"),
      taxNumber: read("00011122233", " CPF  000.111 222/3-3 "),
    });
  });

  it("keeps every well-formed reading as it was given, tax numbers as their digits", () => {
    fc.assert(
      fc.property(someDraft, (draft) => {
        expect(checkedReading(printed(draft))).toEqual({ ok: true, value: printed(draft, "digits") });
      }),
    );
  });
});

describe("accept-reading-checked: a reading that breaks a rule is refused whole, by the name of the field", () => {
  const name = (value: string) => ({ ...receipt.receiver, name: read(value) });
  const tax = (value: string) => ({ ...receipt.receiver, taxNumber: read(value) });

  it.each([
    ["a total of zero", { total: read(0) }, "total.value"],
    ["a negative total", { total: read(-48000) }, "total.value"],
    ["a total with a fraction of a centavo", { total: read(480.5) }, "total.value"],
    ["a total above the largest", { total: read(largestAmount + 1) }, "total.value"],
    ["a total that is not finite", { total: read(Number.POSITIVE_INFINITY) }, "total.value"],
    ["a day that does not exist", { date: read("2026-02-30") }, "date.value"],
    ["a day written another way", { date: read("14/01/2026") }, "date.value"],
    ["a blank excerpt of the kind", { kind: read("receipt", " ") }, "kind.excerpt"],
    ["an empty excerpt of the total", { total: read(48000, "") }, "total.excerpt"],
    ["an excerpt of the day too long", { date: read("2026-01-14", "x".repeat(longestExcerpt + 1)) }, "date.excerpt"],
    ["a blank receiver's name", { receiver: name("  \n ") }, "receiver.name.value"],
    ["a receiver's name too long", { receiver: name("x".repeat(longestName + 1)) }, "receiver.name.value"],
    [
      "a receiver's name with a blank excerpt",
      { receiver: { ...receipt.receiver, name: read("Depósito Exemplo Ltda", "\t") } },
      "receiver.name.excerpt",
    ],
    ["a tax number of 10 digits", { receiver: tax("000.000.000-0") }, "receiver.taxNumber.value"],
    ["a tax number of 12 digits", { receiver: tax("000.000.000-000") }, "receiver.taxNumber.value"],
    ["a tax number of 13 digits", { receiver: tax("00.000.000/0000-0") }, "receiver.taxNumber.value"],
    ["a tax number of 15 digits", { receiver: tax("00.000.000/0000-000") }, "receiver.taxNumber.value"],
    ["a tax number partly hidden", { receiver: tax("***.000.000-**") }, "receiver.taxNumber.value"],
    ["a tax number with a letter", { receiver: tax("00.000.000/0000-0A") }, "receiver.taxNumber.value"],
    ["a tax number with other punctuation", { receiver: tax("00,000,000/0000-00") }, "receiver.taxNumber.value"],
    [
      "a tax number with an excerpt too long",
      { receiver: { ...receipt.receiver, taxNumber: read("00000000000000", "x".repeat(longestExcerpt + 1)) } },
      "receiver.taxNumber.excerpt",
    ],
    ["a blank payer's name", { payer: { name: read(""), taxNumber: absent } }, "payer.name.value"],
    [
      "a payer's name with an empty excerpt",
      { payer: { name: read("Fulana Exemplo", ""), taxNumber: absent } },
      "payer.name.excerpt",
    ],
    [
      "a payer's tax number of 11 letters",
      { payer: { name: absent, taxNumber: read("abcdefghijk") } },
      "payer.taxNumber.value",
    ],
    [
      "a payer's tax number with a blank excerpt",
      { payer: { name: absent, taxNumber: read("00000000000", " ") } },
      "payer.taxNumber.excerpt",
    ],
    ["too many items", { items: Array(mostItems + 1).fill(item(100)) }, "items"],
    ["an item of zero", { items: [item(48000), item(0)] }, "items[1].amount"],
    ["an item with a fraction", { items: [item(480.25)] }, "items[0].amount"],
    ["an item above the largest", { items: [item(largestAmount + 1)] }, "items[0].amount"],
    ["an item with a blank description", { items: [{ ...item(100), description: " " }] }, "items[0].description"],
    [
      "an item with a description too long",
      { items: [item(100), { ...item(100), description: "x".repeat(longestDescription + 1) }] },
      "items[1].description",
    ],
    ["an item with an empty excerpt", { items: [{ ...item(100), excerpt: "" }] }, "items[0].excerpt"],
    [
      "an item with an excerpt too long",
      { items: [{ ...item(100), excerpt: "x".repeat(longestExcerpt + 1) }] },
      "items[0].excerpt",
    ],
  ])("refuses a reading with %s", (_what, change, field) => {
    expect(checkedReading({ ...receipt, ...change } as Draft)).toEqual(refusedAt(field));
  });

  it("names the first field at fault, in the order of the reading", () => {
    const broken: Draft = {
      ...receipt,
      total: read(0, ""),
      date: read("2026-02-30"),
      payer: { name: read(""), taxNumber: read("1") },
      items: [item(0)],
    };

    expect(checkedReading(broken)).toEqual(refusedAt("total.value"));
    expect(checkedReading({ ...broken, total: read(1, "") })).toEqual(refusedAt("total.excerpt"));
    expect(checkedReading({ ...broken, total: absent })).toEqual(refusedAt("date.value"));
    expect(checkedReading({ ...broken, total: absent, date: absent })).toEqual(refusedAt("payer.name.value"));
    expect(checkedReading({ ...broken, total: absent, date: absent, payer: receipt.payer })).toEqual(
      refusedAt("items[0].amount"),
    );
  });

  it("takes the bounds themselves: the largest amount, the longest texts, the most items", () => {
    const longest: Draft = {
      ...receipt,
      total: read(largestAmount, "x".repeat(longestExcerpt)),
      receiver: { name: read("x".repeat(longestName)), taxNumber: read("00000000000") },
      items: Array(mostItems).fill({
        description: "x".repeat(longestDescription),
        amount: largestAmount,
        excerpt: "x".repeat(longestExcerpt),
      }),
    };

    expect(checkedReading(longest).ok).toBe(true);
    expect([longestName, longestDescription, longestExcerpt, mostItems, largestAmount]).toEqual([
      200, 200, 300, 100, 100_000_000_000,
    ]);
  });

  it("takes an amount of one centavo, and an excerpt with spaces around its words", () => {
    expect(checkedReading({ ...receipt, total: read(1, " R$ 0,01 ") }).ok).toBe(true);
  });
});

describe("accept-reading-remarks: a reading holds what else the document says, each an excerpt, bounded in length and in number", () => {
  const conditions = [" Pagamento em 2 parcelas: 50% na entrega, 50% em 30 dias.", "Garantia de 90 dias."];
  const remark = "Garantia de 90 dias.";

  it("keeps each remark as it is written, in the order given, beside the other fields", () => {
    const reading = checkedReading({ ...receipt, remarks: conditions });

    expect(reading).toEqual({ ok: true, value: { ...accepted(checkedReading(receipt)), remarks: conditions } });
  });

  it("keeps a reading with no remark as one with none", () => {
    expect(checkedReading(receipt)).toMatchObject({ ok: true, value: { remarks: [] } });
  });

  it.each([
    ["a blank remark", [" \n "], "remarks[0]"],
    ["an empty remark", [remark, ""], "remarks[1]"],
    ["a remark too long", [remark, remark, remark, "x".repeat(longestExcerpt + 1)], "remarks[3]"],
    ["too many remarks", Array(mostRemarks + 1).fill(remark), "remarks"],
  ])("refuses a reading with %s whole, by the remark's path", (_what, remarks, field) => {
    expect(checkedReading({ ...receipt, remarks })).toEqual(refusedAt(field));
  });

  it("takes the bounds themselves: the most remarks, each the longest an excerpt may be", () => {
    expect(checkedReading({ ...receipt, remarks: Array(mostRemarks).fill("x".repeat(longestExcerpt)) }).ok).toBe(true);
    expect(mostRemarks).toBe(20);
  });

  it("names the remarks after every other field, and their number before any one of them", () => {
    expect(checkedReading({ ...receipt, items: [item(0)], remarks: [""] })).toEqual(refusedAt("items[0].amount"));
    expect(checkedReading({ ...receipt, remarks: Array(mostRemarks + 1).fill("") })).toEqual(refusedAt("remarks"));
  });
});

describe("accept-reading-arithmetic: a reading says whether its items add up to its total, and by how much they do not", () => {
  const reading = (draft: Draft): Reading => {
    const checked = checkedReading(draft);
    if (!checked.ok) {
      throw new Error(`refused: ${checked.refusal.field}`);
    }
    return checked.value;
  };

  it("says the invented receipt's one item adds up to its total", () => {
    expect(arithmeticOf(reading(receipt))).toEqual({ itemsAddUp: "yes" });
  });

  it("says by how much the items come to more or less than the total", () => {
    expect(arithmeticOf(reading(withItems(read(71000), [33000, 38000])))).toEqual({ itemsAddUp: "yes" });
    expect(arithmeticOf(reading(withItems(read(71000), [33000, 38050])))).toEqual({
      itemsAddUp: "no",
      difference: 50,
    });
    expect(arithmeticOf(reading(withItems(read(71000), [33000])))).toEqual({ itemsAddUp: "no", difference: -38000 });
  });

  it("does not know when there is no item, or when the total was not read", () => {
    expect(arithmeticOf(reading(withItems(read(48000), [])))).toEqual({ itemsAddUp: "unknown" });
    expect(arithmeticOf(reading(withItems(absent, [48000])))).toEqual({ itemsAddUp: "unknown" });
    expect(arithmeticOf(reading(withItems(unreadable, [48000])))).toEqual({ itemsAddUp: "unknown" });
    expect(arithmeticOf(reading(withItems(absent, [])))).toEqual({ itemsAddUp: "unknown" });
  });

  it("gives the items' sum minus the total, exactly, for any well-formed reading", () => {
    fc.assert(
      fc.property(someDraft, (draft) => {
        const arithmetic = arithmeticOf(reading(printed(draft)));
        const items = draft.items.reduce((sum, each) => sum + each.amount, 0);
        if (draft.items.length === 0 || draft.total.state !== "read") {
          expect(arithmetic).toEqual({ itemsAddUp: "unknown" });
        } else if (items === draft.total.value) {
          expect(arithmetic).toEqual({ itemsAddUp: "yes" });
        } else {
          expect(arithmetic).toEqual({ itemsAddUp: "no", difference: centavos(items - draft.total.value) });
        }
      }),
    );
  });
});

describe("accept-store-refuses-invalid-rows: a reading kept as JSON is read back only when it is one", () => {
  const kept = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
  const { kind: _kind, ...withoutKind } = receipt;
  const { remarks: _remarks, ...withoutRemarks } = receipt;
  const [line] = receipt.items;

  it("gives back any well-formed reading kept as JSON, as it was", () => {
    fc.assert(
      fc.property(someDraft, (draft) => {
        const reading = printed(draft, "digits");

        expect(readingOf(kept(reading))).toEqual({ ok: true, value: reading });
      }),
    );
  });

  it("gives back the invented receipt kept as JSON, its tax number as its digits", () => {
    expect(readingOf(kept(receipt))).toEqual(checkedReading(receipt));
  });

  it.each([
    ["nothing", null, "kind"],
    ["a list", [], "kind"],
    ["no kind", withoutKind, "kind"],
    ["a total as text", { ...receipt, total: { state: "read", value: "48000", excerpt: "x" } }, "total"],
    ["a payer that is null", { ...receipt, payer: null }, "payer.name"],
    ["an item without an excerpt", { ...receipt, items: [{ description: "Areia", amount: 100 }] }, "items[0].excerpt"],
    ["an item with a unit price", { ...receipt, items: [{ ...line, unit: 12000 }] }, "items[0].unit"],
    ["a field more", { ...receipt, purpose: "material" }, "purpose"],
    ["no remarks", withoutRemarks, "remarks"],
    ["remarks as one text", { ...receipt, remarks: "Garantia de 90 dias." }, "remarks"],
    ["a remark that is not text", { ...receipt, remarks: ["Garantia de 90 dias.", { text: "x" }] }, "remarks[1]"],
  ])("refuses %s by the field of another shape", (_what, value, field) => {
    expect(readingOf(kept(value))).toEqual({ ok: false, refusal: { problem: "of-another-shape", field } });
  });

  it("refuses a value of the shape that breaks a rule of a reading, by the field at fault", () => {
    expect(readingOf(kept({ ...receipt, total: read(0) }))).toEqual(refusedAt("total.value"));
    expect(readingOf(kept({ ...receipt, items: [{ ...line, excerpt: " " }] }))).toEqual(refusedAt("items[0].excerpt"));
    expect(readingOf(kept({ ...receipt, remarks: ["x".repeat(longestExcerpt + 1)] }))).toEqual(refusedAt("remarks[0]"));
  });
});
