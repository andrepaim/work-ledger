import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { appearancesOf } from "../../src/core/appearances.ts";
import { type Bank, emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { emptyConversations } from "../../src/core/conversation.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import {
  bankEvidenceId,
  bankPaymentId,
  documentPayment,
  otherSideOf,
  payingOf,
  paymentAsked,
  paymentProposalId,
  paymentUnder,
} from "../../src/core/document-payments.ts";
import { bankConfirmation, bankEvidenceOf } from "../../src/core/evidence.ts";
import { jobReceipts } from "../../src/core/job-receipts.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { emptyLedger, type Ledger, ownSide, type Payment } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { type Paying, type PayRefusal, payAgainRefusal, payDocument, payees } from "../../src/core/pay.ts";
import type { Identifier, People, Person } from "../../src/core/people.ts";
import { type Books, type Change, decide, type Proposal } from "../../src/core/proposals.ts";
import { checkedReading, type Draft } from "../../src/core/reading.ts";
import { questionOf } from "../../src/core/review.ts";
import { jobs, jobTotals, paymentJob, recordedFor } from "../../src/core/totals.ts";
import { proposedPersonId } from "../../src/core/who-is-who.ts";
import { absent, receipt } from "./reading-support.ts";
import { accepted, bought, paid, reading } from "./support.ts";

// The owner saying which of the bank's movements paid a document: an invented receipt of R$ 2.020,00 of 21 January
// 2026 from an invented contractor to an invented depot, invented movements near it and invented people. Every name, id,
// tax number, amount and request here is invented.

const hash = "a".repeat(64);
const otherHash = "b".repeat(64);
const at = "2026-12-10T17:05:00.000Z";

const said = (value: string) => ({ state: "read", value, excerpt: value }) as const;

/** The receipt of R$ 2.020,00 of 21 January 2026, from the contractor to the depot, unless `changes` say, under `content`. */
function document(changes: Partial<Draft> = {}, content = hash): ReadingRecord {
  const draft: Draft = {
    ...receipt,
    total: { state: "read", value: 2_020_00, excerpt: "TOTAL R$ 2.020,00" },
    date: said("2026-01-21"),
    receiver: { name: said("Depósito Central Ltda"), taxNumber: absent },
    payer: { name: said("Empreiteiro Inventado"), taxNumber: absent },
    ...changes,
  };
  return { hash: content, state: "read", reading: accepted(checkedReading(draft)), model: "m", at };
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

/** A bank that kept `movements` in one import of January 2026. */
const bankOf = (movements: readonly Movement[]): Bank =>
  accepted(recordImport(emptyBank, reading("january", movements, { from: "2026-01-01", to: "2026-01-31" })));

const depotName: Identifier = { kind: "name", value: "deposito central" };
const contractorName: Identifier = { kind: "name", value: "empreiteiro inventado" };
const clientName: Identifier = { kind: "name", value: "cliente inventado" };

/** The depot as the owner registers it from paying the receipt: nobody's, named as the bank writes it. */
const depot: Person = { id: proposedPersonId(depotName), name: "DEPOSITO CENTRAL", identifiers: [depotName] };

/** A world: the books, and the documents read, of which the appearances are worked out as the pages work them out. */
type World = { readonly books: Books; readonly readings: readonly ReadingRecord[] };

/** The receipt, `records` beside it, a bank of `movements`, and the books holding `parts`. */
function world(movements: readonly Movement[], parts: Partial<Books> = {}, records = [document()]): World {
  return {
    books: { ledger: emptyLedger, bank: bankOf(movements), people: [], proposals: [], ...parts },
    readings: records,
  };
}

const appearancesIn = ({ books, readings }: World) =>
  appearancesOf(emptyConversations, books.bank, readings).appearances;

/** A payment of the first document read of `world` by the movement `transaction`, under `request`. */
const paying = (world: World, transaction: string, request = "pedido-1"): Paying => ({
  record: world.readings[0] ?? document(),
  movement: { source: "saldo", transaction },
  request,
  author: "owner",
  at,
  zone: jobTimeZone,
});

/** The outcome of paying the first document of `world` by `transaction`, under `request`. */
const pay = (world: World, transaction: string, request?: string) =>
  payDocument(world.books, appearancesIn(world), paying(world, transaction, request));

/** The confirmation, by the owner, of the proposal of a payment under `request`, against version 1. */
const confirmation = (request = "pedido-1") => ({
  id: request,
  proposal: paymentProposalId(request),
  expectedVersion: 1,
  author: "owner",
  at,
  action: "confirm",
});

/** The payment the movement `transaction` made of the receipt, from `payer` to `receiver`, for `job`. */
const paymentBy = (transaction: string, payer: string, receiver: string, job?: string): Payment => ({
  id: bankPaymentId({ source: "saldo", transaction }),
  payer,
  receiver,
  amount: centavos(2_020_00),
  job,
  origin: "bank",
  documents: [hash],
});

/** The link of the movement `transaction` as the bank evidence of the payment it made. */
const linkOf = (transaction: string) => ({
  id: bankEvidenceId({ source: "saldo", transaction }),
  payment: bankPaymentId({ source: "saldo", transaction }),
  source: "saldo" as const,
  transaction,
});

describe("accept-pay-document: the owner says which movement paid a document, a proposal confirmed at once", () => {
  it("records the other side of nobody's as a person first, then the payment from the business to them, then its link to the movement, in one proposal confirmed under the request's id", () => {
    const kept = world([moved("pix", 22)]);
    const payment = paymentBy("pix", ownSide, depot.id);
    const changes: readonly Change[] = [
      { kind: "record-person", person: depot },
      { kind: "record-payment", payment },
      { kind: "link-bank-evidence", evidence: linkOf("pix") },
    ];

    expect(pay(kept, "pix")).toEqual({
      ok: true,
      value: {
        ...kept.books,
        ledger: { ...emptyLedger, payments: [payment], bankEvidence: [linkOf("pix")] },
        people: [depot],
        proposals: [{ id: "paid:pedido-1", state: "confirmed", version: 2, changes, decisions: [confirmation()] }],
      },
    });
    expect(paymentProposalId("pedido-1")).toBe("paid:pedido-1");
    expect(bankPaymentId({ source: "saldo", transaction: "pix" })).toBe('bank-payment:["saldo","pix"]');
    expect(bankEvidenceId({ source: "saldo", transaction: "pix" })).toBe('bank-evidence:["saldo","pix"]');
  });

  it("pays a person recorded without recording anyone, and records the payment of a movement that came in from the payer to the business", () => {
    const contractor: Person = { id: "contractor", name: "Empreiteiro", identifiers: [contractorName] };
    const kept = world([moved("in", 20, { direction: "in", counterparty: "Outro Nome" })], { people: [contractor] });
    const after = accepted(pay(kept, "in"));

    expect(after.people).toEqual([contractor]);
    expect(after.ledger.payments).toEqual([paymentBy("in", "contractor", ownSide)]);
    expect(after.proposals[0]?.changes.map(({ kind }) => kind)).toEqual(["record-payment", "link-bank-evidence"]);
  });

  it("tells the other side by the document's party on the side of the movement, else by the movement's counterparty at the bank", () => {
    const byDocument = world([moved("in", 20, { direction: "in", counterparty: "Cliente Inventado" })]);
    const byBank = world([moved("in", 20, { direction: "in", counterparty: "Cliente Inventado" })], {}, [
      document({ payer: { name: absent, taxNumber: absent } }),
    ]);

    expect(accepted(pay(byDocument, "in")).people).toEqual([
      { id: proposedPersonId(contractorName), name: "Empreiteiro Inventado", identifiers: [contractorName] },
    ]);
    expect(accepted(pay(byBank, "in")).people).toEqual([
      { id: proposedPersonId(clientName), name: "Cliente Inventado", identifiers: [clientName] },
    ]);
  });

  it("finds the party of the document under its tax number, the appearance being a person's though they hold only its name", () => {
    const tax: Identifier = { kind: "tax-number", value: "00000000000191" };
    const holder: Person = { id: "depot", name: "Depósito", identifiers: [depotName] };
    const kept = world([moved("pix", 22, { counterparty: undefined })], { people: [holder] }, [
      document({ receiver: { name: said("Depósito Central Ltda"), taxNumber: said(tax.value) } }),
    ]);

    expect(accepted(pay(kept, "pix")).ledger.payments).toEqual([paymentBy("pix", ownSide, "depot")]);
  });

  it("accept-payment-job: records the payment with no job, though an item has the document in its evidence, the payment counting for that item's job", () => {
    const item = bought("item", 2_020, { job: "cozinha", day: "2026-01-21", evidence: [otherHash, hash] });
    const ledger: Ledger = { ...emptyLedger, items: [bought("other", 1, { job: "banheiro" }), item] };
    const after = accepted(pay(world([moved("pix", 22)], { ledger }), "pix")).ledger;
    const payment = after.payments[0] as Payment;

    expect(payment.job).toBeUndefined();
    expect(paymentJob(after, payment)).toBe("cozinha");
    expect(accepted(pay(world([moved("pix", 22)]), "pix")).ledger.payments[0]?.job).toBeUndefined();
  });

  it("refuses, changing nothing, a movement that is not among the document's candidates, and a document that has none by its nature", () => {
    const kept = world([moved("far", 25), moved("other-amount", 22, { amount: centavos(2_020_01) }), moved("pix", 22)]);
    const refusals = [
      pay(kept, "far"),
      pay(kept, "other-amount"),
      pay(kept, "nothing"),
      payDocument(kept.books, appearancesIn(kept), {
        ...paying(kept, "pix"),
        movement: { source: "x" as "saldo", transaction: "pix" },
      }),
      pay({ ...kept, readings: [document({ kind: said("quote") as never })] }, "pix"),
      payDocument(kept.books, appearancesIn(kept), {
        ...paying(kept, "pix"),
        record: { hash, state: "failed", problem: "answer-not-json", field: undefined, model: "m", at },
      }),
    ];

    for (const outcome of refusals) {
      expect(outcome).toEqual({ ok: false, refusal: { reason: "not-a-candidate" } });
    }
  });

  it("accept-near-by-registered: pays a document by a movement of its registered item's amount near its day, and refuses one of the total read", () => {
    const ledger: Ledger = {
      ...emptyLedger,
      items: [bought("item", 2_030, { day: "2026-01-25", evidence: [hash] })],
    };
    const kept = world([moved("read", 21), moved("registered", 26, { amount: centavos(2_030_00) })], { ledger });
    const emptied = world([moved("read", 21)], {
      ledger: { ...emptyLedger, items: [bought("item", 2_020, { evidence: [hash] })] },
    });

    expect(accepted(pay(kept, "registered")).ledger.payments[0]?.amount).toBe(2_030_00);
    expect(pay(kept, "read")).toEqual({ ok: false, refusal: { reason: "not-a-candidate" } });
    expect(pay(emptied, "read")).toEqual({ ok: false, refusal: { reason: "not-a-candidate" } });
  });

  it("refuses, changing nothing, a movement between the owner's own accounts, by its rail or its classification, before anything else", () => {
    const own = [
      moved("redeemed", 22, { rail: "RESGATE_APLIC_FINANCEIRA" }),
      moved("bill", 22, { rail: "PAGAMENTO_FATURA" }),
      moved("debt", 22, { classification: "debt_payment" }),
      moved("transfer", 22, { classification: "internal_transfer" }),
      moved("invested", 22, { classification: "investment" }),
    ];
    const linked: Ledger = {
      ...emptyLedger,
      payments: [paid("p", 2_020)],
      bankEvidence: [{ id: "e", payment: "p", source: "saldo", transaction: "transfer" }],
    };
    const unnamed = world(own, { ledger: linked }, [document({ receiver: { name: absent, taxNumber: absent } })]);

    for (const { transaction } of own) {
      expect(pay(world(own), transaction)).toEqual({ ok: false, refusal: { reason: "own-accounts" } });
      expect(pay(unnamed, transaction)).toEqual({ ok: false, refusal: { reason: "own-accounts" } });
    }
  });

  it("refuses, changing nothing, a document a payment of the ledger names already, and a movement that is the current evidence of a payment", () => {
    const named = paid("earlier", 2_020, { documents: [otherHash, hash] });
    const linked: Ledger = {
      ...emptyLedger,
      payments: [paid("p", 2_020)],
      bankEvidence: [{ id: "e", payment: "p", source: "saldo", transaction: "pix" }],
    };

    expect(pay(world([moved("pix", 22)], { ledger: { ...emptyLedger, payments: [named] } }), "pix")).toEqual({
      ok: false,
      refusal: { reason: "document-paid", payment: "earlier" },
    });
    expect(pay(world([moved("pix", 22)], { ledger: linked }), "pix")).toEqual({
      ok: false,
      refusal: { reason: "movement-paid", payment: "p" },
    });
  });

  it("refuses, saying which, when no identifier tells the other side, when it may be more than one person, when a question asks about it, and when it is nobody's with no name", () => {
    const tax: Identifier = { kind: "tax-number", value: "00000000000191" };
    const unnamed = world([moved("pix", 22, { counterparty: "!!" })], {}, [
      document({ receiver: { name: absent, taxNumber: absent } }),
    ]);
    const both = { name: said("Depósito Central Ltda"), taxNumber: said(tax.value) };
    const twoPeople: People = [
      { id: "matriz", name: "Matriz", identifiers: [tax] },
      { id: "filial", name: "Filial", identifiers: [depotName] },
    ];
    const ambiguous = world([moved("pix", 22)], { people: twoPeople }, [document({ receiver: both })]);
    const question: Proposal = {
      id: "who-is-who:depot",
      state: "pending",
      version: 2,
      changes: [{ kind: "record-person", person: depot }],
      decisions: [],
    };
    const asked = world([moved("pix", 22)], { proposals: [question] });
    const nameless = world([moved("pix", 22, { counterparty: undefined })], {}, [
      document({ receiver: { name: absent, taxNumber: said(tax.value) } }),
    ]);

    expect(pay(unnamed, "pix")).toEqual({ ok: false, refusal: { reason: "no-other-side" } });
    expect(pay(ambiguous, "pix")).toMatchObject({
      ok: false,
      refusal: { reason: "ambiguous", entry: { as: "ambiguous" } },
    });
    expect(pay(asked, "pix")).toMatchObject({
      ok: false,
      refusal: {
        reason: "asked-in-review",
        proposal: "who-is-who:depot",
        entry: { as: "unknown", name: "DEPOSITO CENTRAL" },
      },
    });
    expect(pay(nameless, "pix")).toMatchObject({
      ok: false,
      refusal: { reason: "nameless", entry: { as: "unknown", name: undefined } },
    });
  });

  it("refuses an other side no entry of the appearances given holds as no other side", () => {
    const kept = world([moved("pix", 22)]);

    expect(payDocument(kept.books, [], paying(kept, "pix"))).toEqual({
      ok: false,
      refusal: { reason: "no-other-side" },
    });
  });

  it("does not let a question about someone else, or one decided, stop it", () => {
    const decided: Proposal = {
      id: "who-is-who:depot",
      state: "rejected",
      version: 2,
      changes: [{ kind: "record-person", person: depot }],
      decisions: [],
    };
    const elsewhere: Proposal = {
      id: "who-is-who:client",
      state: "suggested",
      version: 1,
      changes: [{ kind: "record-person", person: { id: "c", name: "C", identifiers: [clientName] } }],
      decisions: [],
    };

    expect(pay(world([moved("pix", 22)], { proposals: [decided, elsewhere] }), "pix").ok).toBe(true);
  });

  it("refuses, changing nothing, the same request twice, and a proposal one of whose changes is refused, all or none", () => {
    const once = accepted(pay(world([moved("pix", 22), moved("other", 21)]), "pix"));
    const taken: Ledger = {
      ...emptyLedger,
      payments: [paid(bankPaymentId({ source: "saldo", transaction: "pix" }), 1)],
    };

    expect(pay({ books: once, readings: [document({}, otherHash)] }, "other")).toMatchObject({
      ok: false,
      refusal: { reason: "duplicate-id", id: "paid:pedido-1" },
    });
    expect(pay(world([moved("pix", 22)], { ledger: taken }), "pix")).toMatchObject({
      ok: false,
      refusal: { reason: "change-refused", index: 1, refusal: { reason: "duplicate-id" } },
    });
  });
});

describe("accept-pay-document: a payment of a document is told from its proposal, found by its document and undone like any other", () => {
  it("tells what a proposal of a payment of a document paid, with or without a person recorded first, from the start of its id only", () => {
    const payment = paymentBy("pix", ownSide, depot.id);
    const evidence = linkOf("pix");
    const proposal = (id: string, changes: readonly Change[]): Proposal => ({
      id,
      state: "suggested",
      version: 1,
      changes,
      decisions: [],
    });
    const recording = { kind: "record-payment", payment } as const;
    const linking = { kind: "link-bank-evidence", evidence } as const;
    const person = { kind: "record-person", person: depot } as const;

    expect(paymentAsked(proposal("paid:p", [person, recording, linking]))).toEqual({
      registers: depot,
      payment,
      evidence,
      document: hash,
    });
    expect(paymentAsked(proposal("paid:", [recording, linking]))).toEqual({
      registers: undefined,
      payment,
      evidence,
      document: hash,
    });
    for (const other of [
      proposal("x:paid:p", [recording, linking]),
      proposal("paid", [recording, linking]),
      proposal("paid:p", []),
      proposal("paid:p", [person]),
      proposal("paid:p", [recording]),
      proposal("paid:p", [linking, recording]),
      proposal("paid:p", [person, linking, recording]),
      proposal("paid:p", [{ kind: "record-payment", payment: { ...payment, documents: [] } }, linking]),
    ]) {
      expect(paymentAsked(other)).toBeUndefined();
    }
  });

  it("tells the other side of a payment, its receiver when the business paid, else its payer", () => {
    expect(otherSideOf(paymentBy("p", ownSide, "depot"))).toBe("depot");
    expect(otherSideOf(paymentBy("p", "client", ownSide))).toBe("client");
  });

  it("finds a document's payment, the first naming it, with its current evidence, and the proposal that recorded it and stands", () => {
    const after = accepted(pay(world([moved("pix", 22)]), "pix"));
    const proposal = after.proposals[0];
    const unlinked: Ledger = { ...emptyLedger, payments: [paid("a", 1), paid("b", 1, { documents: [hash] })] };

    expect(documentPayment(after.ledger, hash)).toEqual({
      payment: paymentBy("pix", ownSide, depot.id),
      evidence: linkOf("pix"),
    });
    expect(documentPayment(unlinked, hash)).toEqual({
      payment: paid("b", 1, { documents: [hash] }),
      evidence: undefined,
    });
    expect(documentPayment(after.ledger, otherHash)).toBeUndefined();
    expect(payingOf(after.proposals, bankPaymentId({ source: "saldo", transaction: "pix" }))).toBe(proposal);
    expect(payingOf(after.proposals, "other")).toBeUndefined();
    expect(paymentUnder(after.proposals, "pedido-1")).toEqual(paymentBy("pix", ownSide, depot.id));
    expect(paymentUnder(after.proposals, "pedido-2")).toBeUndefined();
    expect(
      paymentUnder([{ id: "paid:pedido-3", state: "suggested", version: 1, changes: [], decisions: [] }], "pedido-3"),
    ).toBeUndefined();
  });

  it("finds no proposal that stands once it is undone, and never another kind of proposal confirmed", () => {
    const after = accepted(pay(world([moved("pix", 22)]), "pix"));
    const undone = accepted(decide(after, { ...confirmation(), id: "desfazer-1", expectedVersion: 2, action: "undo" }));
    const other: Proposal = {
      id: "other",
      state: "confirmed",
      version: 2,
      changes: after.proposals[0]?.changes ?? [],
      decisions: [],
    };

    expect(payingOf(undone.proposals, bankPaymentId({ source: "saldo", transaction: "pix" }))).toBeUndefined();
    expect(payingOf([other], bankPaymentId({ source: "saldo", transaction: "pix" }))).toBeUndefined();
  });

  it("asks of a proposal of a payment of a document, in A conferir, as a payment, the other side the person it records, else the one recorded, else none", () => {
    const after = accepted(pay(world([moved("pix", 22)]), "pix"));
    const proposal = after.proposals[0] as Proposal;
    const [, recording, linking] = proposal.changes;
    const withoutPerson = { ...proposal, changes: [recording, linking] as Change[] };
    const asked = { payment: paymentBy("pix", ownSide, depot.id), evidence: linkOf("pix"), document: hash };

    expect(questionOf(proposal, [], [])).toEqual({
      kind: "payments",
      as: "payment",
      registers: depot,
      other: depot,
      declined: false,
      ...asked,
    });
    expect(questionOf(withoutPerson, [depot], [])).toEqual({
      kind: "payments",
      as: "payment",
      registers: undefined,
      other: depot,
      declined: false,
      ...asked,
    });
    expect(questionOf(withoutPerson, [], [])).toMatchObject({ as: "payment", other: undefined });
  });

  it("asks of a proposal of a payment the owner first declined that they declined it, whatever was decided since", () => {
    const proposal = accepted(pay(world([moved("pix", 22)]), "pix")).proposals[0] as Proposal;
    const [confirmed] = proposal.decisions;
    if (confirmed === undefined) {
      throw new Error("decided");
    }
    const declined = { ...confirmed, action: "reject" as const };
    const undo = { ...confirmed, id: "desfazer", expectedVersion: 2, action: "undo" as const };

    expect(questionOf({ ...proposal, decisions: [declined, undo] }, [], [])).toMatchObject({ declined: true });
    expect(questionOf({ ...proposal, decisions: [confirmed, undo, declined] }, [], [])).toMatchObject({
      declined: false,
    });
    expect(questionOf({ ...proposal, decisions: [] }, [], [])).toMatchObject({ declined: false });
  });
});

describe("accept-pay-document: confirming again a payment that waits after an undo", () => {
  it("is refused when another payment names its document, or its other side is no person recorded, and never for its own payment or another proposal", () => {
    const after = accepted(pay(world([moved("pix", 22)]), "pix"));
    const proposal = after.proposals[0] as Proposal;
    const [, recording, linking] = proposal.changes;
    const withoutPerson = { ...proposal, changes: [recording, linking] as Change[] };
    const other = paid("other", 1, { documents: [hash] });

    expect(payAgainRefusal(after, proposal)).toBeUndefined();
    expect(payAgainRefusal({ ...after, people: [] }, proposal)).toBeUndefined();
    expect(
      payAgainRefusal({ ...after, ledger: { ...after.ledger, payments: [...after.ledger.payments, other] } }, proposal),
    ).toEqual({
      reason: "document-paid",
      payment: "other",
    });
    expect(payAgainRefusal({ ...after, people: [] }, withoutPerson)).toEqual({
      reason: "party-not-recorded",
      person: depot.id,
    });
    expect(payAgainRefusal(after, withoutPerson)).toBeUndefined();
    expect(payAgainRefusal(after, { ...proposal, id: "other" })).toBeUndefined();
  });
});

describe("accept-pay-document: properties of paying a document", () => {
  const movements = [
    moved("out-depot", 22),
    moved("out-unnamed", 20, { counterparty: undefined }),
    moved("in-client", 19, { direction: "in", counterparty: "Cliente Inventado" }),
    moved("in-depot", 23, { direction: "in" }),
  ];
  const someWorld = fc.record({
    payerRead: fc.boolean(),
    receiverRead: fc.boolean(),
    recorded: fc.subarray([depotName, contractorName, clientName]),
    transaction: fc.constantFrom(...movements.map(({ transaction }) => transaction)),
  });
  const worldOf = ({
    payerRead,
    receiverRead,
    recorded,
  }: {
    payerRead: boolean;
    receiverRead: boolean;
    recorded: readonly Identifier[];
  }) =>
    world(
      movements,
      {
        people: recorded.map((identifier, index) => ({
          id: `p${index}`,
          name: `Pessoa ${index}`,
          identifiers: [identifier],
        })),
      },
      [
        document({
          receiver: receiverRead
            ? { name: said("Depósito Central Ltda"), taxNumber: absent }
            : { name: absent, taxNumber: absent },
          payer: payerRead
            ? { name: said("Empreiteiro Inventado"), taxNumber: absent }
            : { name: absent, taxNumber: absent },
        }),
        document({}, otherHash),
      ],
    );

  it("holds exactly one more payment, with the document and the movement as its current evidence, confirmed by the bank, and changes nothing else; undone, gives back the ledger and the people", () => {
    let paidOnce = 0;
    fc.assert(
      fc.property(someWorld, (choice) => {
        const kept = worldOf(choice);
        const outcome = pay(kept, choice.transaction);
        if (!outcome.ok) {
          return;
        }
        paidOnce += 1;
        const after = outcome.value;
        const payment = after.ledger.payments.at(-1) as Payment;
        expect(after.ledger.payments).toEqual([...kept.books.ledger.payments, payment]);
        expect(payment.documents).toEqual([hash]);
        expect(bankEvidenceOf(after.ledger, payment.id).map(({ transaction }) => transaction)).toEqual([
          choice.transaction,
        ]);
        expect(bankConfirmation(after.ledger, after.bank, payment.id)).toBe("confirmed");
        expect({
          ...after,
          ledger: kept.books.ledger,
          people: kept.books.people,
          proposals: kept.books.proposals,
        }).toEqual(kept.books);
        expect(after.proposals.slice(0, -1)).toEqual(kept.books.proposals);

        const undone = accepted(
          decide(after, { ...confirmation(), id: "desfazer", expectedVersion: 2, action: "undo" }),
        );
        expect(undone.ledger).toEqual(kept.books.ledger);
        expect(undone.people).toEqual(kept.books.people);
      }),
    );
    expect(paidOnce).toBeGreaterThan(10);
  });

  it("refuses paying the same document again, or another document with the same movement, changing nothing", () => {
    fc.assert(
      fc.property(someWorld, fc.constantFrom(...movements.map(({ transaction }) => transaction)), (choice, again) => {
        const kept = worldOf(choice);
        const outcome = pay(kept, choice.transaction);
        if (!outcome.ok) {
          return;
        }
        const after = { ...kept, books: outcome.value };
        const twice = pay(after, again, "pedido-2");
        const sameMovement = payDocument(after.books, appearancesIn(after), {
          ...paying(after, choice.transaction, "pedido-3"),
          record: after.readings[1] as ReadingRecord,
        });
        expect(twice).toEqual({
          ok: false,
          refusal: { reason: "document-paid", payment: outcome.value.ledger.payments.at(-1)?.id },
        });
        expect((sameMovement as { refusal: PayRefusal }).refusal.reason).toBe("movement-paid");
      }),
    );
  });

  it("gives the other side's person as the receiver of a movement out and the payer of one in, the business the other party", () => {
    fc.assert(
      fc.property(someWorld, (choice) => {
        const kept = worldOf(choice);
        const movement = movements.find(({ transaction }) => transaction === choice.transaction) as Movement;
        const side = payees(kept.books, appearancesIn(kept))(
          (kept.readings[0] as Extract<ReadingRecord, { state: "read" }>).reading,
          movement,
        );
        const outcome = pay(kept, choice.transaction);
        expect(outcome.ok).toBe(side.ok);
        if (outcome.ok && side.ok) {
          const payment = outcome.value.ledger.payments.at(-1) as Payment;
          expect([payment.payer, payment.receiver]).toEqual(
            movement.direction === "out" ? [ownSide, side.value.person.id] : [side.value.person.id, ownSide],
          );
          expect(outcome.value.people).toEqual(
            side.value.registers ? [...kept.books.people, side.value.person] : kept.books.people,
          );
        }
      }),
    );
  });
});

describe("accept-payment-job: confirming an item and paying its document give the same jobs in either order", () => {
  const thirdHash = "c".repeat(64);
  const movements = [moved("pix", 22), moved("in", 20, { direction: "in", counterparty: "Cliente Inventado" })];
  const parties = [ownSide, "client", "supplier"] as const;
  const someJob = fc.constantFrom("cozinha", "banheiro");
  /** A case: the payments and items before, the job of the receipt's item, and the movement that pays it. */
  type Case = {
    readonly payments: readonly {
      readonly job: string | undefined;
      readonly documents: readonly string[];
      readonly parties: readonly [string, string];
    }[];
    readonly items: readonly { readonly job: string; readonly evidence: readonly string[] }[];
    readonly job: string;
    readonly alsoOther: boolean;
    readonly transaction: string;
  };
  const someCase: fc.Arbitrary<Case> = fc.record({
    payments: fc.array(
      fc.record({
        job: fc.option(someJob, { nil: undefined }),
        documents: fc.subarray([otherHash, thirdHash]),
        parties: fc.constantFrom(
          ...parties.flatMap((payer) =>
            parties.filter((other) => other !== payer).map((receiver) => [payer, receiver] as const),
          ),
        ),
      }),
      { maxLength: 3 },
    ),
    items: fc.array(fc.record({ job: someJob, evidence: fc.subarray([otherHash, thirdHash]) }), { maxLength: 3 }),
    job: someJob,
    alsoOther: fc.boolean(),
    transaction: fc.constantFrom(...movements.map(({ transaction }) => transaction)),
  });

  /** The books of a case: its ledger before, and a proposal that waits to record the receipt's item for its job. */
  const booksOf = ({ payments, items, job, alsoOther }: Case) => {
    const ledger: Ledger = {
      ...emptyLedger,
      items: items.map((each, index) => bought(`before-${index}`, 1, each)),
      payments: payments.map(({ job: confirmed, documents, parties: [payer, receiver] }, index) =>
        paid(`before-${index}`, 1, { job: confirmed, documents, payer, receiver }),
      ),
    };
    const item = bought("receipt", 2_020, {
      job,
      day: "2026-01-21",
      evidence: alsoOther ? [otherHash, hash] : [hash],
    });
    const proposal: Proposal = {
      id: "item-proposal",
      state: "suggested",
      version: 1,
      changes: [{ kind: "record-item", item }],
      decisions: [],
    };
    return world(movements, { ledger, proposals: [proposal] });
  };

  /** `books` after the owner's `action` on the item's proposal, against `version`. */
  const onItem = (books: Books, action: "confirm" | "undo", version: number) =>
    accepted(
      decide(books, {
        id: `${action}-item`,
        proposal: "item-proposal",
        expectedVersion: version,
        author: "owner",
        at,
        action,
      }),
    );

  /** What the jobs show of `books`: for each job, the totals and what is recorded for each side, and its receipts. */
  const shown = (books: Books) =>
    ["cozinha", "banheiro"].map((job) => ({
      job,
      totals: parties.map((side) => jobTotals(books.ledger, side, job)),
      recorded: [...parties, ...books.people.map(({ id }) => id)].map((side) => recordedFor(books.ledger, side, job)),
      receipts: jobReceipts(books.ledger, books.bank, job, jobTimeZone),
    }));

  it("gives the same totals, the same sides recorded and the same receipts, the payment counting for the item's job; the item's decision undone, it counts for none", () => {
    fc.assert(
      fc.property(someCase, (drawn) => {
        const before = booksOf(drawn);
        const paidFirst = onItem(accepted(pay(before, drawn.transaction)), "confirm", 1);
        const confirmedFirst = accepted(
          pay({ ...before, books: onItem(before.books, "confirm", 1) }, drawn.transaction),
        );
        const payment = paidFirst.ledger.payments.at(-1) as Payment;

        expect(shown(confirmedFirst)).toEqual(shown(paidFirst));
        expect(jobs(confirmedFirst.ledger)).toEqual(jobs(paidFirst.ledger));
        expect(confirmedFirst.ledger).toEqual(paidFirst.ledger);
        expect(paymentJob(paidFirst.ledger, payment)).toBe(drawn.job);

        for (const after of [paidFirst, confirmedFirst]) {
          const undone = onItem(after, "undo", 2);

          expect(paymentJob(undone.ledger, payment)).toBeUndefined();
          expect(shown({ ...undone, people: before.books.people })).toEqual(shown(before.books));
        }
      }),
    );
  });
});
