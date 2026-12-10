import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { emptyBank } from "../../src/core/bank.ts";
import {
  collapsed,
  correctableItem,
  correctedItem,
  type ItemValues,
  itemChanges,
  itemCorrection,
  knownJobs,
  spelledAsKnown,
} from "../../src/core/item-corrections.ts";
import { emptyLedger, type Item } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import {
  admission,
  type Command,
  decide,
  type Heading,
  type Proposal,
  type ProposalState,
} from "../../src/core/proposals.ts";
import { questionOf } from "../../src/core/review.ts";
import { hashOf } from "./conversation-support.ts";
import { bought, ledgerOf, paid, reais } from "./support.ts";

// Correcting the item of a receipt's proposal before confirming it, over invented items, jobs and decisions.

const hash = hashOf(0xc1);

/** The item a receipt's proposal asks to record, of the kitchen, unless `fields` say otherwise. */
const item = (fields: Partial<Item> = {}): Item =>
  bought(`item:${hash}`, 480, {
    job: "cozinha",
    description: "Brita 2 m³",
    day: "2026-01-14",
    supplierName: "Depósito Exemplo Ltda",
    supplierTaxNumber: "00000000000000",
    evidence: [hash],
    ...fields,
  });

/** A proposal under the id the proposals of items take, holding `changes`, in `state`, decided by `decisions`. */
const proposalOf = (
  changes: Proposal["changes"],
  state: ProposalState = "suggested",
  decisions: readonly Command[] = [],
): Proposal => ({ id: `item-proposal:${hash}`, state, version: 1 + decisions.length, changes, decisions });

/** The proposal of `recorded`, as the import makes it. */
const ofItem = (recorded: Item = item()) => proposalOf([{ kind: "record-item", item: recorded }]);

/** The four fields of `recorded` as they are. */
const valuesOf = ({ job, amount, day, description }: Item): ItemValues => ({ job, amount, day, description });

/** A correction by the owner of the proposal of `item()`, recording `recorded` in its place. */
const correction = (recorded: Item, id = "pedido-1"): Command => ({
  id,
  proposal: ofItem().id,
  expectedVersion: 1,
  author: "owner",
  at: "2026-12-10T17:05:00.000Z",
  action: "correct",
  changes: [{ kind: "record-item", item: recorded }],
});

describe("accept-correct-item: the job, the amount, the day and the description of an item can be corrected before confirming it", () => {
  it("asks a correction of one change recording the proposal's item, same id, evidence and supplier, with the four values given", () => {
    const values = { job: "banheiro", amount: reais(490), day: "2026-01-15", description: "Brita 1 m³" };

    expect(itemCorrection(item(), values)).toEqual({
      action: "correct",
      changes: [{ kind: "record-item", item: { ...item(), ...values } }],
    });
  });

  it.each([
    ["the job", (): Partial<ItemValues> => ({ job: "banheiro" })],
    ["the amount", (): Partial<ItemValues> => ({ amount: centavos(48_001) })],
    ["the day", (): Partial<ItemValues> => ({ day: "2026-01-13" })],
    ["no day in place of one", (): Partial<ItemValues> => ({ day: undefined })],
    ["the description", (): Partial<ItemValues> => ({ description: "Brita 1 m³" })],
  ])("asks a correction when only %s differs", (_what, changed) => {
    const values = { ...valuesOf(item()), ...changed() };

    expect(itemCorrection(item(), values)).toEqual({
      action: "correct",
      changes: [{ kind: "record-item", item: { ...item(), ...values } }],
    });
  });

  it("asks a correction giving a day to an item that had none", () => {
    const values = { ...valuesOf(item()), day: "2026-01-14" };

    expect(itemCorrection(item({ day: undefined }), values)).toEqual({
      action: "correct",
      changes: [{ kind: "record-item", item: item() }],
    });
  });

  it("asks a confirmation when nothing differs, so that corrected always means something was changed", () => {
    expect(itemCorrection(item(), valuesOf(item()))).toEqual({ action: "confirm" });
    expect(itemCorrection(item({ day: undefined }), { ...valuesOf(item()), day: undefined })).toEqual({
      action: "confirm",
    });
  });

  it("takes a job or a description that differs only by its spaces as unchanged, keeping the proposal's spelling", () => {
    const spaced = item({ job: " cozinha  nova ", description: "Brita\t2  m³" });
    const values = { ...valuesOf(spaced), job: "cozinha nova", description: "Brita 2 m³" };

    expect(itemCorrection(spaced, values)).toEqual({ action: "confirm" });
    expect(itemCorrection(spaced, { ...values, amount: reais(1) })).toEqual({
      action: "correct",
      changes: [{ kind: "record-item", item: { ...spaced, amount: reais(1) } }],
    });
  });

  it("asks a confirmation for any item given its own values as a form reads them", () => {
    const anyItem = fc.record({
      job: fc.string({ minLength: 1 }),
      amount: fc.integer({ min: 1, max: 100_000_000_000 }),
      day: fc.option(fc.constantFrom("2026-01-14", "2024-02-29"), { nil: undefined }),
      description: fc.string({ minLength: 1, maxLength: 200 }),
    });

    fc.assert(
      fc.property(anyItem, ({ job, amount, day, description }) => {
        const own = item({ job, amount: centavos(amount), day, description });
        const read = { job: collapsed(job), amount: own.amount, day, description: collapsed(description) };

        expect(itemCorrection(own, read)).toEqual({ action: "confirm" });
      }),
    );
  });

  it("corrects only a proposal of one item, starting from the item it asks to record", () => {
    expect(correctableItem(ofItem())).toEqual(item());
    for (const changes of [
      [],
      [{ kind: "record-payment", payment: paid("p", 480) }],
      [
        { kind: "record-item", item: item() },
        { kind: "record-item", item: item({ id: "item:outro" }) },
      ],
    ] as const) {
      expect(correctableItem(proposalOf(changes))).toBeUndefined();
    }
  });

  it("is decided by the engine: the item corrected recorded in the ledger, the proposal corrected; undoing it gives back what was read", () => {
    const books = { ledger: emptyLedger, bank: emptyBank, people: [], proposals: [ofItem()] };
    const asking = itemCorrection(item(), { ...valuesOf(item()), job: "banheiro", amount: reais(490) });
    const corrected = decide(books, { ...correction(item()), ...asking } as Command);
    const after = corrected.ok ? corrected.value : books;
    const undone = decide(after, {
      ...correction(item(), "pedido-2"),
      expectedVersion: 2,
      action: "undo",
    } as Command);

    expect(after.ledger.items).toEqual([item({ job: "banheiro", amount: reais(490) })]);
    expect(after.proposals[0]?.state).toBe("corrected");
    expect(undone.ok && undone.value.ledger).toEqual(emptyLedger);
    expect(undone.ok && undone.value.proposals[0]?.state).toBe("suggested");
    expect(undone.ok && questionOf(undone.value.proposals[0] as Proposal, [], [])).toMatchObject({ item: item() });
  });
});

describe("accept-correct-item: a job typed that is a known job but for case, accents or spaces takes the known spelling", () => {
  const known = ["Cozinha", "cozinha", "Reforma da área"];

  it("keeps a job known as it is typed", () => {
    expect(spelledAsKnown("cozinha", known)).toBe("cozinha");
    expect(spelledAsKnown("Cozinha", known)).toBe("Cozinha");
  });

  it("gives a job that is a known one but for its case, accents or spaces the first known spelling", () => {
    for (const typed of ["COZINHA", "Cozínha", " cozinha "]) {
      expect(spelledAsKnown(typed, known)).toBe("Cozinha");
    }
    expect(spelledAsKnown("reforma  da  AREA", known)).toBe("Reforma da área");
  });

  it("keeps a job no known one is, even one that differs only by a letter", () => {
    for (const typed of ["cozinhas", "banheiro", "Reforma da areia"]) {
      expect(spelledAsKnown(typed, known)).toBe(typed);
    }
    expect(spelledAsKnown("cozinha", [])).toBe("cozinha");
  });

  it("knows the ledger's jobs and those of item proposals that wait, each once, in pt-BR alphabetical order", () => {
    const ledger = ledgerOf([paid("p", 10, { job: "Zélia" })], [], [], [bought("b", 1, { job: "área" })]);
    const proposals = [
      ofItem(item({ job: "cozinha" })),
      { ...ofItem(item({ job: "Banheiro" })), id: "outra", state: "pending" },
      { ...ofItem(item({ job: "área" })), id: "mesma" },
      { ...ofItem(item({ job: "decidida" })), id: "decidida", state: "confirmed" },
      { ...ofItem(item({ job: "recusada" })), id: "recusada", state: "rejected" },
      { ...proposalOf([{ kind: "assign-job", payment: "p", job: "outra" }]), id: "pagamento" },
    ] satisfies Proposal[];

    expect(knownJobs(ledger, proposals)).toEqual(["área", "Banheiro", "cozinha", "Zélia"]);
    expect(knownJobs(emptyLedger, [])).toEqual([]);
  });
});

describe("accept-corrected-shown: what a correction changed is worked out from the proposal and its last decision", () => {
  it("lists each field changed, in the order job, amount, day, description, with what the proposal said and what was recorded", () => {
    const recorded = item({ job: "banheiro", amount: reais(490), day: undefined, description: "Brita 1 m³" });
    const corrected = proposalOf(ofItem().changes, "corrected", [correction(recorded)]);

    expect(itemChanges(corrected)).toEqual([
      { field: "job", was: "cozinha", now: "banheiro" },
      { field: "amount", was: reais(480), now: reais(490) },
      { field: "day", was: "2026-01-14", now: undefined },
      { field: "description", was: "Brita 2 m³", now: "Brita 1 m³" },
    ]);
    expect(correctedItem(corrected)).toEqual(recorded);
  });

  it("lists only the fields that changed", () => {
    const corrected = proposalOf(ofItem().changes, "corrected", [correction(item({ amount: reais(490) }))]);

    expect(itemChanges(corrected)).toEqual([{ field: "amount", was: reais(480), now: reais(490) }]);
  });

  it("lists nothing while it waits, once confirmed, once a correction is undone, and for a correction that is not of one item", () => {
    const undo: Command = { ...correction(item(), "pedido-2"), action: "undo" };
    const confirm: Command = { ...correction(item()), action: "confirm" };
    const notAnItem = correction(item()) as Extract<Command, { action: "correct" }>;
    const cases = [
      ofItem(),
      proposalOf(ofItem().changes, "confirmed", [confirm]),
      proposalOf(ofItem().changes, "suggested", [correction(item({ amount: reais(1) })), undo]),
      proposalOf(ofItem().changes, "corrected", [{ ...notAnItem, changes: [] }]),
      proposalOf(ofItem().changes, "corrected", [
        { ...notAnItem, changes: [...notAnItem.changes, { kind: "assign-job", payment: "p", job: "x" }] },
      ]),
      proposalOf([{ kind: "assign-job", payment: "p", job: "x" }], "corrected", [correction(item())]),
    ];
    for (const proposal of cases) {
      expect(itemChanges(proposal)).toEqual([]);
    }
    expect(correctedItem(cases[2] as Proposal)).toBeUndefined();
  });

  it("asks the question of a corrected item with the item it recorded, and of any other with the proposal's", () => {
    const recorded = item({ job: "banheiro", amount: reais(490) });
    const corrected = proposalOf(ofItem().changes, "corrected", [correction(recorded)]);

    expect(questionOf(corrected, [], [])).toEqual({ kind: "items", as: "item", item: recorded, file: hash });
    expect(questionOf(ofItem(), [], [])).toEqual({ kind: "items", as: "item", item: item(), file: hash });
  });
});

describe("accept-correct-item-refused: whether a decision would be taken, before any of its changes is looked at", () => {
  const books = (proposal: Proposal = ofItem()) => ({
    ledger: emptyLedger,
    bank: emptyBank,
    people: [],
    proposals: [proposal],
  });
  const heading = (fields: Partial<Heading> = {}): Heading => ({
    id: "pedido-1",
    proposal: ofItem().id,
    expectedVersion: 1,
    action: "correct",
    ...fields,
  });
  const corrected = proposalOf(ofItem().changes, "corrected", [correction(item({ job: "banheiro" }))]);

  it("admits a decision the proposal's state allows at its version, with the state it leads to, changing nothing", () => {
    const kept = books();

    expect(admission(kept, heading())).toEqual({ ok: true, value: { proposal: ofItem(), state: "corrected" } });
    expect(admission(kept, heading({ action: "reject" }))).toEqual({
      ok: true,
      value: { proposal: ofItem(), state: "rejected" },
    });
    expect(kept).toEqual(books());
  });

  it("says a decision whose id the proposal's history holds was taken, whatever its version and action", () => {
    expect(admission(books(corrected), heading({ expectedVersion: 9, action: "confirm" }))).toEqual({
      ok: true,
      value: "taken",
    });
  });

  it("refuses, in order, an unknown proposal, a version not kept, and an action the state does not allow, as decide does", () => {
    const cases = [
      [books(), heading({ proposal: "nada", expectedVersion: 9 }), { reason: "unknown-proposal", id: "nada" }],
      [books(corrected), heading({ id: "pedido-2" }), { reason: "stale-version", current: 2 }],
      [
        books(corrected),
        heading({ id: "pedido-2", expectedVersion: 2 }),
        { reason: "not-allowed", state: "corrected", action: "correct" },
      ],
    ] as const;
    for (const [kept, asked, refusal] of cases) {
      expect(admission(kept, asked)).toEqual({ ok: false, refusal });
      expect(decide(kept, { ...asked, author: "owner", at: "x", action: "correct", changes: [] })).toEqual({
        ok: false,
        refusal,
      });
    }
  });
});
