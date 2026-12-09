import fc from "fast-check";
import type { FailedProblem, ReadingRecord, UnsupportedProblem } from "../../src/core/kept-readings.ts";
import {
  type Draft,
  largestAmount,
  longestDescription,
  longestExcerpt,
  longestName,
  mostItems,
  mostRemarks,
  type Reading,
} from "../../src/core/reading.ts";

// The invented receipt, generators of the drafts a reader may give with every state of every field, and builders of
// what is kept of reading a file. Every name, number, amount, model and hash they make is invented.

/** The invented receipt of test/extraction/fixtures/ as a model would read it. */
export const receipt: Draft = {
  kind: { state: "read", value: "receipt", excerpt: "CUPOM NÃO FISCAL" },
  total: { state: "read", value: 48000, excerpt: "TOTAL R$ 480,00" },
  date: { state: "read", value: "2026-01-14", excerpt: "Data: 14/01/2026 09:42" },
  receiver: {
    name: { state: "read", value: "Depósito Exemplo Ltda", excerpt: "Depósito Exemplo Ltda" },
    taxNumber: { state: "read", value: "00.000.000/0000-00", excerpt: "CNPJ 00.000.000/0000-00 (fictício)" },
  },
  payer: { name: { state: "absent" }, taxNumber: { state: "absent" } },
  items: [{ description: "Brita 2 m³", amount: 48000, excerpt: "Brita 2 m³ 4 x 120,00 480,00" }],
  remarks: [],
};

export const absent = { state: "absent" } as const;
export const unreadable = { state: "unreadable" } as const;

/** Any text a reading may hold: not blank, and up to `longest` long. */
export const text = (longest: number) =>
  fc.string({ minLength: 1, maxLength: longest }).filter((value) => value.trim() !== "");

const someField = <Value>(value: fc.Arbitrary<Value>) =>
  fc.oneof(
    fc.record({ state: fc.constant("read" as const), value, excerpt: text(longestExcerpt) }),
    fc.constant(absent),
    fc.constant(unreadable),
  );

const someAmount = fc.integer({ min: 1, max: largestAmount });

const someDay = fc
  .date({ min: new Date("0000-01-01T00:00:00Z"), max: new Date("9999-12-31T00:00:00Z"), noInvalidDate: true })
  .map((day) => day.toISOString().slice(0, 10));

const someTaxNumber = fc
  .oneof(fc.stringMatching(/^\d{11}$/), fc.stringMatching(/^\d{14}$/))
  .map((digits) => ({ digits, printed: digits.replace(/^(\d{3})(\d{3})/, "$1.$2-") }));

export const someParty = fc.record({ name: someField(text(longestName)), taxNumber: someField(someTaxNumber) });

/** A well-formed draft, each tax number with its digits and as it may be printed. */
export const someDraft = fc.record({
  kind: someField(fc.constantFrom("receipt" as const, "quote" as const, "payment-proof" as const, "other" as const)),
  total: someField(someAmount),
  date: someField(someDay),
  receiver: someParty,
  payer: someParty,
  items: fc.array(
    fc.record({ description: text(longestDescription), amount: someAmount, excerpt: text(longestExcerpt) }),
    { maxLength: mostItems },
  ),
  remarks: fc.array(text(longestExcerpt), { maxLength: mostRemarks }),
});

export type Generated<Arbitrary> = Arbitrary extends fc.Arbitrary<infer Value> ? Value : never;

type TaxNumbers = keyof Generated<typeof someTaxNumber>;

/** The draft that `someDraft` describes, with each tax number as printed, or as its digits. */
export function printed(draft: Generated<typeof someDraft>, form: TaxNumbers = "printed"): Draft {
  const party = (each: Generated<typeof someParty>) => ({
    name: each.name,
    taxNumber:
      each.taxNumber.state === "read" ? { ...each.taxNumber, value: each.taxNumber.value[form] } : each.taxNumber,
  });
  return { ...draft, receiver: party(draft.receiver), payer: party(draft.payer) };
}

/** The model that reads the invented files, and when they are read: the Saturday, an hour after they were fetched. */
export const model = "invented-model-a";
export const readAt = "2026-01-10T13:30:00.000Z";

/** What is kept of the file `hash` read into `reading`, by `model` at `readAt` unless `fields` says otherwise. */
export function readFile(
  hash: string,
  reading: Reading,
  fields: Partial<Pick<Extract<ReadingRecord, { readonly state: "read" }>, "model" | "at">> = {},
): ReadingRecord {
  return { hash, state: "read", reading, model, at: readAt, ...fields };
}

/** What is kept of the file `hash` that can never be sent as it is, found at `at`. */
export function unsupportedFile(hash: string, problem: UnsupportedProblem = "unsupported-document", at = readAt) {
  return { hash, state: "unsupported", problem, at } as const satisfies ReadingRecord;
}

/** What is kept of the file `hash` whose answer was not a reading, with `problem`, by `model` at `at`. */
export function failedFile(
  hash: string,
  problem: FailedProblem = "answer-not-json",
  field: string | undefined = undefined,
  at = readAt,
) {
  return { hash, state: "failed", problem, field, model, at } as const satisfies ReadingRecord;
}
