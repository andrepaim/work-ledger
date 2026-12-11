import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { appearancesOf } from "../../src/core/appearances.ts";
import { type Bank, emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { emptyConversations } from "../../src/core/conversation.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import {
  bankEvidenceId,
  bankPaymentId,
  paymentProposalId,
  paymentProposalOf,
} from "../../src/core/document-payments.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { emptyLedger, ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { nearMovements } from "../../src/core/near-movements.ts";
import { type Pair, pairs } from "../../src/core/pairs.ts";
import { declinePayment, payDocument } from "../../src/core/pay.ts";
import type { Identifier, Person } from "../../src/core/people.ts";
import type { Books, Change, Proposal, ProposalState } from "../../src/core/proposals.ts";
import { checkedReading, type Draft } from "../../src/core/reading.ts";
import { proposedPersonId } from "../../src/core/who-is-who.ts";
import { absent, receipt } from "./reading-support.ts";
import { accepted, bought, nothingSaid, paid, reading } from "./support.ts";

// The payments that can be told at a glance: invented receipts and proofs of R$ 2.020,00 and R$ 990,00 of January
// 2026, from an invented contractor to invented shops, and invented movements near them. Every name, id, tax number,
// amount and request here is invented.

const at = "2026-12-10T17:05:00.000Z";
const hashes = { a: "a".repeat(64), b: "b".repeat(64), c: "c".repeat(64), d: "d".repeat(64) } as const;
const said = (value: string) => ({ state: "read", value, excerpt: value }) as const;

/** A receipt of R$ 2.020,00 of `day` of January 2026 to the depot, unless `changes` say, under `hash`. */
function document(hash: string, day: number, changes: Partial<Draft> = {}): ReadingRecord {
  const draft: Draft = {
    ...receipt,
    total: { state: "read", value: 2_020_00, excerpt: "TOTAL R$ 2.020,00" },
    date: said(`2026-01-${String(day).padStart(2, "0")}`),
    receiver: { name: said("Depósito Central Ltda"), taxNumber: absent },
    payer: { name: said("Empreiteiro Inventado"), taxNumber: absent },
    ...changes,
  };
  return { hash, state: "read", reading: accepted(checkedReading(draft)), model: "m", at };
}

/** A movement of R$ 2.020,00 at noon in São Paulo of `day` of January 2026, out to the depot, unless `fields` say. */
function moved(transaction: string, day: number, fields: Partial<Movement> = {}): Movement {
  return {
    source: "saldo",
    transaction,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: `2026-01-${String(day).padStart(2, "0")}T15:00:00.000Z`,
    amount: centavos(2_020_00),
    direction: "out",
    description: `Movimento ${transaction}`,
    bankDescription: `MOVIMENTO ${transaction}`,
    counterparty: "DEPOSITO CENTRAL",
    accountKind: "bank",
    rail: "PIX",
    classification: "expense",
    ...fields,
  };
}

const bankOf = (movements: readonly Movement[]): Bank =>
  accepted(recordImport(emptyBank, reading("january", movements, { from: "2026-01-01", to: "2026-01-31" })));

/** A world: the books, and the documents read, in the order the pages list them. */
type World = { readonly books: Books; readonly readings: readonly ReadingRecord[] };

function world(movements: readonly Movement[], readings: readonly ReadingRecord[], parts: Partial<Books> = {}): World {
  return { books: { ledger: emptyLedger, bank: bankOf(movements), people: [], proposals: [], ...parts }, readings };
}

const appearancesIn = ({ books, readings }: World) =>
  appearancesOf(emptyConversations, books.bank, readings).appearances;

const pairsOf = (kept: World) => pairs(kept.books, appearancesIn(kept), kept.readings, jobTimeZone);

/** Each pair as the hash of its document and the transaction of its movement. */
const shortly = (found: readonly Pair[]) =>
  found.map(({ record, candidate }) => [record.hash, candidate.row.movement.transaction]);

const depotName: Identifier = { kind: "name", value: "deposito central" };
const depot: Person = { id: proposedPersonId(depotName), name: "DEPOSITO CENTRAL", identifiers: [depotName] };

/** A proposal of a payment of the document `hash` by the movement `transaction`, under `request`, in `state`. */
function asked(
  hash: string,
  transaction: string,
  state: ProposalState,
  request = "pedido-0",
  source = "saldo" as const,
): Proposal {
  const key = { source, transaction };
  const changes: readonly Change[] = [
    {
      kind: "record-payment",
      payment: paid(bankPaymentId(key), 2_020, { payer: ownSide, receiver: depot.id, documents: [hash] }),
    },
    { kind: "link-bank-evidence", evidence: { id: bankEvidenceId(key), payment: bankPaymentId(key), ...key } },
  ];
  return { id: paymentProposalId(request), state, version: 2, changes, decisions: [] };
}

describe("accept-pairs: a document and the one movement that may have paid it, and paid nothing else", () => {
  it("pairs a receipt with its one movement near it, saying the record, what it was looked for by, the candidate and the other side", () => {
    const kept = world([moved("pix", 22)], [document(hashes.a, 21)]);
    const near = nearMovements(kept.books.bank, kept.books.ledger, document(hashes.a, 21), jobTimeZone, nothingSaid);

    expect(pairsOf(kept)).toEqual([
      {
        record: document(hashes.a, 21),
        near,
        candidate: near?.candidates[0],
        side: { person: depot, registers: true },
      },
    ]);
    expect(near?.candidates).toHaveLength(1);
  });

  it("says a person recorded as the other side, who answering yes would not register", () => {
    const recorded: Person = { id: "depot", name: "Depósito", identifiers: [depotName] };
    const kept = world([moved("pix", 22)], [document(hashes.a, 21)], { people: [recorded] });

    expect(pairsOf(kept).map(({ side }) => side)).toEqual([{ person: recorded, registers: false }]);
  });

  it("pairs a proof of payment as a receipt, and never a quote, a document with no total or a file not read", () => {
    const proof = document(hashes.a, 21, { kind: said("payment-proof") as Draft["kind"] });
    const quote = document(hashes.b, 21, { kind: said("quote") as Draft["kind"] });
    const noTotal = document(hashes.c, 21, { total: absent });
    const failed: ReadingRecord = {
      hash: hashes.d,
      state: "failed",
      problem: "answer-not-json",
      field: undefined,
      model: "m",
      at,
    };

    expect(shortly(pairsOf(world([moved("pix", 22)], [proof])))).toEqual([[hashes.a, "pix"]]);
    expect(pairsOf(world([moved("pix", 22)], [quote, noTotal, failed]))).toEqual([]);
  });

  it("leaves out a document with two movements near it, and a movement near two documents", () => {
    expect(pairsOf(world([moved("pix", 22), moved("ted", 20)], [document(hashes.a, 21)]))).toEqual([]);
    expect(pairsOf(world([moved("pix", 22)], [document(hashes.a, 21), document(hashes.b, 23)]))).toEqual([]);
    expect(pairsOf(world([], [document(hashes.a, 21)]))).toEqual([]);
  });

  it("leaves out a document a payment names, which does not keep its movement from being another document's only one", () => {
    const named = { ...emptyLedger, payments: [paid("earlier", 2_020, { documents: [hashes.a] })] };

    expect(pairsOf(world([moved("pix", 22)], [document(hashes.a, 21)], { ledger: named }))).toEqual([]);
    expect(
      shortly(pairsOf(world([moved("pix", 22)], [document(hashes.a, 21), document(hashes.b, 23)], { ledger: named }))),
    ).toEqual([[hashes.b, "pix"]]);
  });

  it("leaves out a movement that is the current evidence of a payment", () => {
    const linked = {
      ...emptyLedger,
      payments: [paid("p", 2_020)],
      bankEvidence: [{ id: "e", payment: "p", source: "saldo", transaction: "pix" } as const],
    };

    expect(pairsOf(world([moved("pix", 22)], [document(hashes.a, 21)], { ledger: linked }))).toEqual([]);
  });

  it("leaves out a movement between the owner's own accounts, and one whose other side cannot be told, as paying the document refuses them", () => {
    const tax: Identifier = { kind: "tax-number", value: "00000000000191" };
    const question: Proposal = {
      id: "who-is-who:depot",
      state: "suggested",
      version: 1,
      changes: [{ kind: "record-person", person: depot }],
      decisions: [],
    };
    const cases: readonly World[] = [
      world([moved("pix", 22, { classification: "internal_transfer" })], [document(hashes.a, 21)]),
      world(
        [moved("pix", 22, { counterparty: "!!" })],
        [document(hashes.a, 21, { receiver: { name: absent, taxNumber: absent } })],
      ),
      world(
        [moved("pix", 22)],
        [document(hashes.a, 21, { receiver: { name: said("Depósito Central Ltda"), taxNumber: said(tax.value) } })],
        {
          people: [
            { id: "matriz", name: "Matriz", identifiers: [tax] },
            { id: "filial", name: "Filial", identifiers: [depotName] },
          ],
        },
      ),
      world([moved("pix", 22)], [document(hashes.a, 21)], { proposals: [question] }),
      world(
        [moved("pix", 22, { counterparty: undefined })],
        [document(hashes.a, 21, { receiver: { name: absent, taxNumber: said(tax.value) } })],
      ),
    ];

    for (const each of cases) {
      expect(pairsOf(each)).toEqual([]);
      expect(payDocument(each.books, appearancesIn(each), paying(each, "pix")).ok).toBe(false);
    }
  });

  it("leaves out a document and a movement a proposal of a payment asks about, in whatever state, and no other", () => {
    const kept = (proposals: readonly Proposal[]) =>
      shortly(pairsOf(world([moved("pix", 22)], [document(hashes.a, 21)], { proposals })));
    const other: Proposal = { id: "other", state: "suggested", version: 1, changes: [], decisions: [] };

    for (const state of ["suggested", "pending", "rejected", "confirmed"] as const) {
      expect(kept([asked(hashes.a, "pix", state)])).toEqual([]);
    }
    expect(kept([other, asked(hashes.b, "pix", "rejected"), asked(hashes.a, "ted", "rejected")])).toEqual([
      [hashes.a, "pix"],
    ]);
    expect(kept([asked(hashes.a, "pix", "rejected", "pedido-0", "outra" as "saldo")])).toEqual([[hashes.a, "pix"]]);
  });

  it("finds the last proposal kept of a payment of a document by a movement, in whatever state", () => {
    const first = asked(hashes.a, "pix", "rejected", "pedido-1");
    const last = asked(hashes.a, "pix", "suggested", "pedido-2");
    const other: Proposal = { id: "other", state: "suggested", version: 1, changes: [], decisions: [] };
    const pix = { source: "saldo", transaction: "pix" } as const;

    expect(paymentProposalOf([other, first, last, asked(hashes.b, "pix", "rejected")], hashes.a, pix)).toBe(last);
    expect(paymentProposalOf([first, other], hashes.a, pix)).toBe(first);
    expect(paymentProposalOf([first], hashes.b, pix)).toBeUndefined();
    expect(paymentProposalOf([first], hashes.a, { ...pix, transaction: "ted" })).toBeUndefined();
    expect(paymentProposalOf([other], hashes.a, pix)).toBeUndefined();
  });

  it("puts the pairs of the same name first, then the document's day looked for, newest first, then the order of the documents", () => {
    const amount = (value: number) => ({ state: "read", value, excerpt: String(value) }) as const;
    const other = { counterparty: "Outra Loja" };
    const kept = world(
      [
        moved("old-same", 3),
        moved("new-other", 25, { ...other, amount: centavos(1_00) }),
        moved("old-other", 10, { ...other, amount: centavos(2_00) }),
        moved("new-other-2", 25, { ...other, amount: centavos(3_00) }),
      ],
      [
        document(hashes.a, 10, { total: amount(2_00) }),
        document(hashes.b, 25, { total: amount(3_00) }),
        document(hashes.c, 3),
        document(hashes.d, 25, { total: amount(1_00) }),
      ],
    );

    expect(shortly(pairsOf(kept))).toEqual([
      [hashes.c, "old-same"],
      [hashes.b, "new-other-2"],
      [hashes.d, "new-other"],
      [hashes.a, "old-other"],
    ]);
  });

  it("looks for a document by what was registered from it", () => {
    const ledger = { ...emptyLedger, items: [bought("item", 2_030, { day: "2026-01-25", evidence: [hashes.a] })] };
    const kept = world(
      [moved("read", 21), moved("registered", 26, { amount: centavos(2_030_00) })],
      [document(hashes.a, 21)],
      { ledger },
    );

    expect(shortly(pairsOf(kept))).toEqual([[hashes.a, "registered"]]);
    expect(pairsOf(kept)[0]?.near.date).toBe("2026-01-25");
  });
});

/** A payment of the document `hash` of `kept` by the movement `transaction`, under `request`. */
function paying(kept: World, transaction: string, request = "pedido-1", hash?: string) {
  return {
    record: kept.readings.find((each) => each.hash === hash) ?? (kept.readings[0] as ReadingRecord),
    movement: { source: "saldo", transaction } as const,
    request,
    author: "owner",
    at,
    zone: jobTimeZone,
  };
}

describe("accept-pairs: properties of the pairs", () => {
  const days = [5, 8, 10, 12, 20] as const;
  const someWorld = fc.record({
    documents: fc.array(
      fc.record({ day: fc.constantFrom(...days), cents: fc.constantFrom(1_00, 2_00), named: fc.boolean() }),
      { maxLength: 4 },
    ),
    movements: fc.array(
      fc.record({
        day: fc.integer({ min: 2, max: 23 }),
        cents: fc.constantFrom(1_00, 2_00),
        who: fc.constantFrom("Loja Um", "Loja Dois", undefined),
      }),
      { maxLength: 5 },
    ),
  });
  type Drawn = typeof someWorld extends fc.Arbitrary<infer Value> ? Value : never;
  const shops = ["Loja Um", "Loja Dois"] as const;

  /** The world drawn, and after its movements and documents those of `more`. */
  const worldOf = (
    { documents, movements }: Drawn,
    more: { readonly movements: readonly Movement[]; readonly readings: readonly ReadingRecord[] } = {
      movements: [],
      readings: [],
    },
  ): World =>
    world(
      [
        ...movements.map(({ day, cents, who }, index) =>
          moved(`m${index}`, day, { amount: centavos(cents), counterparty: who }),
        ),
        ...more.movements,
      ],
      [
        ...documents.map(({ day, cents, named }, index) =>
          document(String(index).repeat(64), day, {
            total: { state: "read", value: cents, excerpt: "TOTAL" },
            receiver: { name: named ? said(shops[index % 2] as string) : absent, taxNumber: absent },
          }),
        ),
        ...more.readings,
      ],
    );

  const keyOf = ({ record, candidate, side }: Pair) =>
    JSON.stringify([record.hash, candidate.row.movement.transaction, side.person.id]);

  /** A document and a movement of the same day and an amount nothing drawn has, each the other's only one near. */
  const sureHash = "f".repeat(64);
  const sureMovement = moved("sure", 15, { amount: centavos(9_00) });
  const sureDocument = document(sureHash, 15, { total: { state: "read", value: 9_00, excerpt: "TOTAL" } });

  it("puts no document and no movement in two pairs, and pays every pair's movement for its document", () => {
    fc.assert(
      fc.property(someWorld, (drawn) => {
        const kept = worldOf(drawn, { movements: [sureMovement], readings: [sureDocument] });
        const listed = pairsOf(kept);
        expect(shortly(listed)).toContainEqual([sureHash, "sure"]);
        const documents = listed.map(({ record }) => record.hash);
        const movements = listed.map(({ candidate }) => candidate.row.movement.transaction);
        expect(new Set(documents).size).toBe(documents.length);
        expect(new Set(movements).size).toBe(movements.length);
        for (const pair of listed) {
          const outcome = payDocument(
            kept.books,
            appearancesIn(kept),
            paying(kept, pair.candidate.row.movement.transaction, "pedido-1", pair.record.hash),
          );
          expect(outcome.ok).toBe(true);
        }
      }),
    );
  });

  it("takes a pair out once paid or declined, leaving every other pair as it was, but a person paying recorded", () => {
    fc.assert(
      fc.property(someWorld, fc.nat(), fc.boolean(), (drawn, which, yes) => {
        const kept = worldOf(drawn);
        const before = pairsOf(kept);
        const pair = before[which % Math.max(before.length, 1)];
        if (pair === undefined) {
          return;
        }
        const answer = yes ? payDocument : declinePayment;
        const books = accepted(
          answer(
            kept.books,
            appearancesIn(kept),
            paying(kept, pair.candidate.row.movement.transaction, "pedido-1", pair.record.hash),
          ),
        );
        const after = pairsOf({ ...kept, books });
        const others = before.filter((each) => each !== pair);
        expect(after.map(keyOf)).toEqual(others.map(keyOf));
        expect(after.map(({ side }) => side.registers)).toEqual(
          others.map(
            ({ side }) => side.registers && !(yes && pair.side.registers && side.person.id === pair.side.person.id),
          ),
        );
      }),
    );
  });
});

describe("accept-pair-answered: saying no to a movement for a document records the same proposal, rejected", () => {
  it("suggests the proposal paying would make and rejects it at once, as the owner, changing only the proposals", () => {
    const kept = world([moved("pix", 22)], [document(hashes.a, 21)]);
    const yes = accepted(payDocument(kept.books, appearancesIn(kept), paying(kept, "pix")));
    const no = accepted(declinePayment(kept.books, appearancesIn(kept), paying(kept, "pix")));

    expect(no).toEqual({
      ...kept.books,
      proposals: [
        {
          id: "paid:pedido-1",
          state: "rejected",
          version: 2,
          changes: yes.proposals[0]?.changes,
          decisions: [
            { id: "pedido-1", proposal: "paid:pedido-1", expectedVersion: 1, author: "owner", at, action: "reject" },
          ],
        },
      ],
    });
  });

  it("refuses as paying refuses, changing nothing", () => {
    const named = { ...emptyLedger, payments: [paid("earlier", 2_020, { documents: [hashes.a] })] };
    const own = world([moved("pix", 22, { classification: "internal_transfer" })], [document(hashes.a, 21)]);
    const answered = world([moved("pix", 22)], [document(hashes.a, 21)], {
      proposals: [asked(hashes.b, "x", "rejected", "pedido-1")],
    });
    const decline = (each: World, transaction = "pix") =>
      declinePayment(each.books, appearancesIn(each), paying(each, transaction));

    expect(decline(world([moved("pix", 22)], [document(hashes.a, 21)]), "far")).toEqual({
      ok: false,
      refusal: { reason: "not-a-candidate" },
    });
    expect(decline(world([moved("pix", 22)], [document(hashes.a, 21)], { ledger: named }))).toEqual({
      ok: false,
      refusal: { reason: "document-paid", payment: "earlier" },
    });
    expect(decline(own)).toEqual({ ok: false, refusal: { reason: "own-accounts" } });
    expect(decline(answered)).toMatchObject({ ok: false, refusal: { reason: "duplicate-id" } });
  });
});
