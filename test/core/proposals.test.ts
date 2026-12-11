import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { bankConfirmation } from "../../src/core/evidence.ts";
import {
  available,
  type BankEvidence,
  emptyLedger,
  type Obligation,
  openBalance,
  ownSide,
  recordOfParty,
  withdraw,
} from "../../src/core/ledger.ts";
import { type Outcome, refused } from "../../src/core/outcome.ts";
import {
  addIdentifier,
  type Identifier,
  type People,
  type PeopleRefusal,
  type Person,
  recordPerson,
  removeIdentifier,
  renameFrom,
} from "../../src/core/people.ts";
import {
  type Action,
  type Books,
  type Change,
  type Command,
  decide,
  type PeopleChange,
  type Proposal,
  type ProposalRefusal,
  type ProposalState,
  proposalChart,
  suggest,
  undoRefusal,
} from "../../src/core/proposals.ts";
import { jobTotals } from "../../src/core/totals.ts";
import { perTest } from "../per-test.ts";
import { hashOf } from "./conversation-support.ts";
import {
  accepted,
  allocation,
  bought,
  fridayMovements,
  fridayTransactions,
  gravelReceipt,
  ledgerOf,
  owed,
  paid,
  reading,
  reais,
  sandReceipt,
} from "./support.ts";

// The invented Friday: one R$ 800 transfer that may cover two receipts. Every name, time and amount is invented.

const gravel = perTest(() => owed("gravel", 480, { purpose: { kind: "reimbursement", item: "gravel-receipt" } }));
const sand = perTest(() => owed("sand", 320, { purpose: { kind: "reimbursement", item: "sand-receipt" } }));
const transfer = perTest(() => paid("transfer", 800));

const coversBoth = perTest((): readonly Change[] => [
  { kind: "allocate", allocation: allocation(transfer(), gravel(), 480) },
  { kind: "allocate", allocation: allocation(transfer(), sand(), 320) },
]);
const coversGravelOnly = perTest((): readonly Change[] => [
  { kind: "allocate", allocation: allocation(transfer(), gravel(), 480) },
]);

const start = perTest(
  (): Books => ({
    ledger: ledgerOf([transfer()], [gravel(), sand()], [], [gravelReceipt(), sandReceipt()]),
    bank: emptyBank,
    people: [],
    proposals: [],
  }),
);
const suggested = perTest(() => accepted(suggest(start(), { id: "covers-both", changes: coversBoth() })));

// The invented people the business deals with, and the ways they appear: a chat sender as wacli writes one, the key of
// an invented name and invented tax numbers.

const contractorChat: Identifier = { kind: "chat-sender", source: "wacli", value: "5500000000001@s.whatsapp.net" };
const clientChat: Identifier = { kind: "chat-sender", source: "wacli", value: "5500000000009@s.whatsapp.net" };
const depotName: Identifier = { kind: "name", value: "deposito exemplo" };
const depotTax: Identifier = { kind: "tax-number", value: "00000000000191" };
const clientTax: Identifier = { kind: "tax-number", value: "00000000011" };
const contractor: Person = { id: "contractor", name: "Empreiteiro Inventado", identifiers: [contractorChat] };
const depot: Person = { id: "depot", name: "Depósito Exemplo Ltda", identifiers: [depotTax] };

function command(id: string, action: Action, expectedVersion = 1, changes = coversGravelOnly()): Command {
  const base = { id, proposal: "covers-both", expectedVersion, author: "operator", at: "2026-01-09T18:00:00-03:00" };
  return action === "correct" ? { ...base, action, changes } : { ...base, action };
}

const only = (books: Books) => {
  const [proposal] = books.proposals;
  if (proposal === undefined) {
    throw new Error("no proposal");
  }
  return proposal;
};

describe("suggesting a change", () => {
  it("keeps it as a suggestion at version 1, with no decision", () => {
    expect(suggested().proposals).toEqual([
      { id: "covers-both", state: "suggested", version: 1, changes: coversBoth(), decisions: [] },
    ]);
  });

  it("changes nothing in the ledger until someone confirms it", () => {
    expect(suggested().ledger).toBe(start().ledger);
  });

  it("keeps earlier suggestions, in order", () => {
    const two = accepted(suggest(suggested(), { id: "another", changes: coversGravelOnly() }));

    expect(two.proposals.map((proposal) => proposal.id)).toEqual(["covers-both", "another"]);
  });

  it("refuses a second suggestion under an identifier already used", () => {
    expect(suggest(suggested(), { id: "covers-both", changes: coversGravelOnly() })).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "covers-both" },
    });
  });

  it("refuses a suggestion that proposes nothing", () => {
    expect(suggest(start(), { id: "empty", changes: [] })).toEqual({ ok: false, refusal: { reason: "no-changes" } });
  });
});

describe("accept-confirm-all-or-nothing: confirming applies every change of a proposal, or none", () => {
  it("applies both allocations of the R$ 800 transfer and records who decided, when, and from which version", () => {
    const confirm = command("click-1", "confirm");
    const books = accepted(decide(suggested(), confirm));

    expect(only(books)).toEqual({
      id: "covers-both",
      state: "confirmed",
      version: 2,
      changes: coversBoth(),
      decisions: [confirm],
    });
    expect(openBalance(books.ledger, gravel())).toBe(0);
    expect(openBalance(books.ledger, sand())).toBe(0);
    expect(available(books.ledger, transfer())).toBe(0);
  });

  it("applies none when one change is refused, and says which change and why", () => {
    const tooMuch: readonly Change[] = [
      { kind: "allocate", allocation: allocation(transfer(), gravel(), 480) },
      { kind: "allocate", allocation: allocation(transfer(), sand(), 320.01) },
    ];
    const books = accepted(suggest(start(), { id: "covers-both", changes: tooMuch }));

    expect(decide(books, command("click-1", "confirm"))).toEqual({
      ok: false,
      refusal: {
        reason: "change-refused",
        index: 1,
        refusal: { reason: "exceeds-available", available: reais(320) },
      },
    });
  });

  it("applies each kind of change: a payment, its job, an obligation and an allocation", () => {
    const cash = paid("cash", 250, { job: undefined, origin: "statement" });
    const visit = owed("visit", 250, { purpose: { kind: "service" } });
    const changes: readonly Change[] = [
      { kind: "record-payment", payment: cash },
      { kind: "assign-job", payment: "cash", job: "kitchen" },
      { kind: "record-obligation", obligation: visit },
      { kind: "allocate", allocation: allocation(cash, visit, 250) },
    ];
    const books = accepted(suggest(start(), { id: "covers-both", changes }));
    const { ledger } = accepted(decide(books, command("click-1", "confirm")));

    expect(ledger.payments).toEqual([transfer(), { ...cash, job: "kitchen" }]);
    expect(openBalance(ledger, visit)).toBe(0);
  });

  it("undoes a confirmed allocation and refunds the money in one decision, or does neither", () => {
    const confirmed = accepted(decide(suggested(), command("click-1", "confirm")));
    const undo = (amount: number): readonly Change[] => [
      { kind: "withdraw", allocation: "transfer-to-gravel" },
      { kind: "refund", refund: { id: "returned", payment: "transfer", amount: reais(amount) } },
    ];
    const decideOn = (changes: readonly Change[]) =>
      decide(accepted(suggest(confirmed, { id: "undo", changes })), {
        ...command("click-2", "confirm"),
        proposal: "undo",
      });

    expect(decideOn(undo(480.01))).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 1, refusal: { reason: "exceeds-available", available: reais(480) } },
    });

    const { ledger } = accepted(decideOn(undo(480)));

    expect(openBalance(ledger, gravel())).toBe(reais(480));
    expect(available(ledger, transfer())).toBe(0);
  });

  it("leaves every other proposal as it was", () => {
    const two = accepted(suggest(suggested(), { id: "another", changes: coversGravelOnly() }));
    const books = accepted(decide(two, command("click-1", "reject")));

    expect(books.proposals.map((proposal) => proposal.state)).toEqual(["rejected", "suggested"]);
    expect(books.proposals[1]).toBe(two.proposals[1]);
  });

  it("decides the proposal the command names, not the first one", () => {
    const two = accepted(suggest(suggested(), { id: "another", changes: coversGravelOnly() }));
    const books = accepted(decide(two, { ...command("click-1", "confirm"), proposal: "another" }));

    expect(books.proposals.map((proposal) => proposal.state)).toEqual(["suggested", "confirmed"]);
    expect(openBalance(books.ledger, sand())).toBe(reais(320));
  });

  it("refuses a decision on a proposal that does not exist", () => {
    expect(decide(start(), command("click-1", "confirm"))).toEqual({
      ok: false,
      refusal: { reason: "unknown-proposal", id: "covers-both" },
    });
  });
});

describe("correcting, rejecting and leaving pending", () => {
  it("applies the corrected changes in place of the suggested ones, and keeps the suggestion as it was", () => {
    const correct = command("click-1", "correct");
    const books = accepted(decide(suggested(), correct));

    expect(only(books)).toEqual({
      id: "covers-both",
      state: "corrected",
      version: 2,
      changes: coversBoth(),
      decisions: [correct],
    });
    expect(openBalance(books.ledger, gravel())).toBe(0);
    expect(openBalance(books.ledger, sand())).toBe(reais(320));
  });

  it("refuses a correction to nothing", () => {
    expect(decide(suggested(), command("click-1", "correct", 1, []))).toEqual({
      ok: false,
      refusal: { reason: "no-changes" },
    });
  });

  it("refuses a correction whose changes the ledger refuses", () => {
    const unknown: readonly Change[] = [{ kind: "assign-job", payment: "missing", job: "kitchen" }];

    expect(decide(suggested(), command("click-1", "correct", 1, unknown))).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 0, refusal: { reason: "unknown-payment", id: "missing" } },
    });
  });

  it.each(["reject", "defer"] as const)("records a decision to %s without touching the ledger", (action) => {
    const books = accepted(decide(suggested(), command("click-1", action)));

    expect(books.ledger).toBe(suggested().ledger);
    expect(only(books).decisions).toEqual([command("click-1", action)]);
  });

  it("lets a proposal left pending be confirmed later, from its new version", () => {
    const pending = accepted(decide(suggested(), command("click-1", "defer")));
    const books = accepted(decide(pending, command("click-2", "confirm", 2)));

    expect(only(books).state).toBe("confirmed");
    expect(only(books).version).toBe(3);
    expect(available(books.ledger, transfer())).toBe(0);
  });
});

describe("accept-confirm-idempotent: confirming the same proposal twice leaves one decision", () => {
  const confirmed = perTest(() => accepted(decide(suggested(), command("click-1", "confirm"))));

  it("changes nothing when the same confirmation arrives again", () => {
    const again = accepted(decide(confirmed(), command("click-1", "confirm")));

    expect(again).toBe(confirmed());
    expect(only(again).decisions).toHaveLength(1);
    expect(again.ledger.allocations).toHaveLength(2);
    expect(jobTotals(again.ledger, "contractor", "kitchen")).toEqual(
      jobTotals(confirmed().ledger, "contractor", "kitchen"),
    );
  });

  it("refuses a second, separate confirmation, so the allocations are not applied twice", () => {
    expect(decide(confirmed(), command("click-2", "confirm")).ok).toBe(false);
    expect(decide(confirmed(), command("click-2", "confirm", 2))).toEqual({
      ok: false,
      refusal: { reason: "not-allowed", state: "confirmed", action: "confirm" },
    });
  });

  it("keeps the earlier decisions when every accepted command of any run is sent again", () => {
    const actions = fc.constantFrom<Action>("confirm", "correct", "reject", "defer", "undo");
    const attempt = fc.record({
      action: actions,
      expectedVersion: fc.integer({ min: 1, max: 3 }),
      correction: fc.nat(2),
    });
    /**
     * What a correction may carry: an allocation; a person; or a person and an identifier the people refuse. An undo
     * then takes back the person, or is refused for the allocation, which has no reverse.
     */
    const corrections = (): readonly (readonly Change[])[] => [
      coversGravelOnly(),
      [{ kind: "record-person", person: depot }],
      [
        { kind: "record-person", person: depot },
        { kind: "add-identifier", person: "contractor", identifier: depotTax },
      ],
    ];

    fc.assert(
      fc.property(fc.array(attempt, { maxLength: 8 }), (attempts) => {
        const commands = attempts.map((each, index) =>
          command(`click-${index}`, each.action, each.expectedVersion, corrections()[each.correction]),
        );
        const taken: Command[] = [];
        let books: Books = { ...suggested(), people: [contractor] };
        for (const each of commands) {
          const outcome = decide(books, each);
          if (outcome.ok) {
            books = outcome.value;
            taken.push(each);
          }
        }

        expect(only(books).decisions).toEqual(taken);
        expect(only(books).version).toBe(1 + taken.length);
        expect(taken.map((each) => each.expectedVersion)).toEqual(taken.map((_each, index) => index + 1));
        for (const each of taken) {
          expect(accepted(decide(books, each))).toBe(books);
        }
      }),
    );
  });
});

describe("accept-stale-version-refused: a change made against an outdated version is refused", () => {
  it("refuses a decision made on version 1 once the proposal is at version 2, and says the current version", () => {
    const pending = accepted(decide(suggested(), command("click-1", "defer")));

    expect(decide(pending, command("click-2", "reject"))).toEqual({
      ok: false,
      refusal: { reason: "stale-version", current: 2 },
    });
  });

  it("refuses a decision made on a version the proposal has not reached", () => {
    expect(decide(suggested(), command("click-1", "confirm", 2))).toEqual({
      ok: false,
      refusal: { reason: "stale-version", current: 1 },
    });
  });

  it("changes nothing: the proposal can still be decided from its current version", () => {
    const pending = accepted(decide(suggested(), command("click-1", "defer")));

    expect(decide(pending, command("click-2", "confirm")).ok).toBe(false);
    expect(only(accepted(decide(pending, command("click-3", "confirm", 2)))).decisions).toHaveLength(2);
  });
});

describe("the lifecycle of a proposal", () => {
  const states = Object.keys(proposalChart) as ProposalState[];
  const actions: readonly Action[] = ["confirm", "correct", "reject", "defer", "undo"];

  /** The suggestion of an item that confirming records, which a correction records under another id, both undoable. */
  const reversible = perTest(() =>
    accepted(suggest(start(), { id: "covers-both", changes: [{ kind: "record-item", item: bought("cement", 150) }] })),
  );
  const corrected = (): readonly Change[] => [{ kind: "record-item", item: bought("lime", 90) }];

  /** The actions that take a new proposal to each state, found by walking the chart from "suggested". */
  function paths(): Map<ProposalState, readonly Action[]> {
    const found = new Map<ProposalState, readonly Action[]>([["suggested", []]]);
    const queue: ProposalState[] = ["suggested"];
    for (const state of queue) {
      for (const action of actions) {
        const next = proposalChart[state][action];
        if (next !== undefined && !found.has(next)) {
          found.set(next, [...(found.get(state) ?? []), action]);
          queue.push(next);
        }
      }
    }
    return found;
  }

  function reach(state: ProposalState): Books {
    const path = paths().get(state) ?? [];
    return path.reduce(
      (books, action, index) => accepted(decide(books, command(`path-${index}`, action, index + 1, corrected()))),
      reversible(),
    );
  }

  it("is the one of the design document: a decision is never erased, and undoing one takes the proposal back to waiting", () => {
    expect(proposalChart).toEqual({
      suggested: { confirm: "confirmed", correct: "corrected", reject: "rejected", defer: "pending" },
      pending: { confirm: "confirmed", correct: "corrected", reject: "rejected", undo: "suggested" },
      confirmed: { undo: "suggested" },
      corrected: { undo: "suggested" },
      rejected: { undo: "suggested" },
    });
  });

  it("reaches every state from a new suggestion", () => {
    expect([...paths().keys()].sort()).toEqual([...states].sort());
    for (const state of states) {
      expect(only(reach(state)).state).toBe(state);
    }
  });

  it.each(states.flatMap((state) => actions.map((action) => [state, action] as const)))(
    "from %s, %s goes where the chart says or is refused",
    (state, action) => {
      const books = reach(state);
      const version = only(books).version;
      const outcome = decide(books, command("next", action, version, corrected()));
      const target = proposalChart[state][action];

      if (target === undefined) {
        expect(outcome).toEqual({ ok: false, refusal: { reason: "not-allowed", state, action } });
      } else {
        expect(only(accepted(outcome)).state).toBe(target);
        expect(only(accepted(outcome)).version).toBe(version + 1);
      }
    },
  );
});

describe("accept-relink-by-decision: bank evidence is linked or replaced by a proposal the operator confirms", () => {
  // The bank's side of the invented Friday: read on Saturday with the R$ 800,00 transfer, and re-read on Monday
  // without it and with two transactions of the same content under other ids. Every identifier is invented.
  const received = () => fridayMovements()[0];
  const stage = () => fridayMovements()[1];
  const bill = () => fridayMovements()[2];
  const reissued = perTest(() => ({ ...received(), transaction: "00000000-0000-4000-8000-000000000106" }));
  const alsoReissued = perTest(() => ({ ...received(), transaction: "00000000-0000-4000-8000-000000000107" }));
  const saturday = perTest(() => accepted(recordImport(emptyBank, reading("saturday", fridayMovements()))));
  const monday = perTest(() =>
    accepted(recordImport(saturday(), reading("monday", [reissued(), alsoReissued(), stage(), bill()]))),
  );
  const tuesday = perTest(() =>
    accepted(recordImport(monday(), reading("tuesday", [received(), reissued(), alsoReissued(), stage(), bill()]))),
  );

  const evidence = (id: string, movement: Movement): BankEvidence => ({
    id,
    payment: transfer().id,
    source: movement.source,
    transaction: movement.transaction,
  });
  const first = perTest(() => evidence("first", received()));
  const confirm = (books: Books, proposal: string, id = `confirm-${proposal}`) =>
    decide(books, { ...command(id, "confirm"), proposal });
  const proposed = (books: Books, id: string, changes: readonly Change[]) => accepted(suggest(books, { id, changes }));

  const linking = perTest(() =>
    proposed({ ...start(), bank: saturday() }, "link", [{ kind: "link-bank-evidence", evidence: first() }]),
  );
  const linked = perTest(() => accepted(confirm(linking(), "link")));
  const relink = (id: string, movement: Movement): Change => ({
    kind: "relink-bank-evidence",
    evidence: evidence(id, movement),
    replaces: first().id,
  });
  const onMonday = perTest(() => proposed({ ...linked(), bank: monday() }, "relink", [relink("second", reissued())]));

  it("links nothing while the link is only suggested, and links it once the operator confirms it", () => {
    expect(linking().ledger).toBe(start().ledger);
    expect(linked().ledger.bankEvidence).toEqual([first()]);
    expect(bankConfirmation(linked().ledger, linked().bank, transfer().id)).toBe("confirmed");
  });

  it("replaces the evidence the bank no longer brings once the operator confirms the re-link", () => {
    const books = accepted(confirm(onMonday(), "relink"));

    expect(books.ledger.bankEvidence).toEqual([first(), evidence("second", reissued())]);
    expect(bankConfirmation(books.ledger, books.bank, transfer().id)).toBe("re-linked");
    expect(books.ledger.allocations).toEqual(onMonday().ledger.allocations);
  });

  it("never changes the bank", () => {
    expect(linked().bank).toBe(saturday());
    expect(accepted(confirm(onMonday(), "relink")).bank).toBe(monday());
    expect(accepted(decide(onMonday(), { ...command("reject", "reject"), proposal: "relink" })).bank).toBe(monday());
  });

  it("refuses a re-link confirmed after the bank brought the evidence back, and changes nothing", () => {
    const books = { ...onMonday(), bank: tuesday() };

    expect(confirm(books, "relink")).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 0, refusal: { reason: "evidence-still-present" } },
    });
    const rejected = accepted(decide(books, { ...command("reject", "reject"), proposal: "relink" }));

    expect(rejected.proposals.map((each) => [each.id, each.state, each.version])).toEqual([
      ["link", "confirmed", 2],
      ["relink", "rejected", 2],
    ]);
    expect(rejected.ledger).toBe(books.ledger);
  });

  it("refuses a second re-link of the same evidence once another was confirmed, and changes nothing", () => {
    const both = proposed(onMonday(), "relink-again", [relink("third", alsoReissued())]);
    const books = accepted(confirm(both, "relink"));

    expect(confirm(books, "relink-again")).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 0, refusal: { reason: "stale-evidence", current: "second" } },
    });
    expect(books.ledger.bankEvidence).toEqual([first(), evidence("second", reissued())]);
  });

  it("refuses a link confirmed after the bank stopped bringing the transaction", () => {
    expect(confirm({ ...linking(), bank: monday() }, "link")).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 0, refusal: { reason: "transaction-missing", since: "monday" } },
    });
  });
});

describe("accept-item-by-proposal: a proposal records an item, alone or with what points at it, all or nothing", () => {
  // The cement receipt of the invented Friday, read from a photo in the kitchen group, and the reimbursement the
  // contractor asked for it. Every name, hash and amount is invented.
  const cement = perTest(() =>
    bought("cement-receipt", 150, { description: "Cimento 50 kg", day: "2026-01-08", evidence: [hashOf(4)] }),
  );
  const forCement = perTest(() => owed("cement", 150, { purpose: { kind: "reimbursement", item: "cement-receipt" } }));
  const empty = perTest((): Books => ({ ledger: emptyLedger, bank: emptyBank, people: [], proposals: [] }));
  const proposing = (books: Books, changes: readonly Change[]) =>
    accepted(suggest(books, { id: "covers-both", changes }));
  const confirmed = (books: Books) => decide(books, command("click-1", "confirm"));

  it("records nothing while the item is only suggested, and records it once the operator confirms", () => {
    const suggestion = proposing(empty(), [{ kind: "record-item", item: cement() }]);
    const books = accepted(confirmed(suggestion));

    expect(suggestion.ledger).toBe(emptyLedger);
    expect(books.ledger).toEqual({ ...emptyLedger, items: [cement()] });
    expect(only(books).state).toBe("confirmed");
  });

  it("records an item, the reimbursement that points at it and the allocation that repays it, in one decision", () => {
    const books = accepted(
      confirmed(
        proposing(start(), [
          { kind: "record-item", item: cement() },
          { kind: "record-obligation", obligation: forCement() },
          { kind: "record-payment", payment: paid("pix-cement", 150) },
          { kind: "allocate", allocation: allocation(paid("pix-cement", 150), forCement(), 150) },
        ]),
      ),
    );

    expect(books.ledger.items).toEqual([gravelReceipt(), sandReceipt(), cement()]);
    expect(books.ledger.obligations).toEqual([gravel(), sand(), forCement()]);
    expect(openBalance(books.ledger, forCement())).toBe(0);
  });

  it("refuses the reimbursement before its item whole, and records neither", () => {
    const books = proposing(start(), [
      { kind: "record-obligation", obligation: forCement() },
      { kind: "record-item", item: cement() },
    ]);

    expect(confirmed(books)).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 0, refusal: { reason: "unknown-item", id: "cement-receipt" } },
    });
  });

  it("refuses a malformed item by its place among the changes and its field, and applies none of the others", () => {
    const books = proposing(empty(), [
      { kind: "record-payment", payment: paid("pix-cement", 150) },
      { kind: "record-item", item: { ...cement(), evidence: [hashOf(4), hashOf(4)] } },
    ]);

    expect(confirmed(books)).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 1, refusal: { reason: "malformed", field: "evidence" } },
    });
  });

  it("refuses an item under an identifier the ledger already holds", () => {
    const books = proposing(start(), [{ kind: "record-item", item: { ...cement(), id: "sand-receipt" } }]);

    expect(confirmed(books)).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 0, refusal: { reason: "duplicate-id", id: "sand-receipt" } },
    });
  });

  it("records an item a correction puts in place of the suggested one", () => {
    const suggestion = proposing(empty(), [{ kind: "record-item", item: cement() }]);
    const fixed = { ...cement(), amount: reais(155) };
    const books = accepted(
      decide(suggestion, command("click-1", "correct", 1, [{ kind: "record-item", item: fixed }])),
    );

    expect(books.ledger.items).toEqual([fixed]);
  });
});

// The people of the invented Friday are decided like everything else: a proposal says who is who, and only a person's
// decision changes the people.

/** The start of the invented Friday, with the contractor and the depot known by the identifiers they appear under. */
const known = perTest((): Books => ({ ...start(), people: [contractor, depot] }));
const client: Person = { id: "client", name: "Cliente Inventado", identifiers: [clientChat] };

/** The books with a proposal of `changes` suggested under `id`. */
const proposedIn = (books: Books, changes: readonly Change[], id = "who-is-who") =>
  accepted(suggest(books, { id, changes }));

/** A decision on the proposal `id` at version 1, a correction carrying `changes`. */
const deciding = (books: Books, action: Action, id = "who-is-who", changes?: readonly Change[]) =>
  decide(books, { ...command(`${action}-${id}`, action, 1, changes), proposal: id });

/** The refusal of a decision whose change at `index` was refused, and why. */
const changeRefused = (index: number, refusal: unknown) => ({
  ok: false,
  refusal: { reason: "change-refused", index, refusal },
});

describe("accept-proposal-changes-people: a confirmed proposal changes the people in order, together with the ledger", () => {
  it("records a person and then gives them one more identifier, and changes nothing until it is confirmed", () => {
    const suggestion = proposedIn(start(), [
      { kind: "record-person", person: depot },
      { kind: "add-identifier", person: "depot", identifier: depotName },
    ]);
    const books = accepted(deciding(suggestion, "confirm"));

    expect(suggestion.people).toBe(start().people);
    expect(books.people).toEqual([{ ...depot, identifiers: [depotTax, depotName] }]);
    expect(books.ledger).toBe(start().ledger);
    expect(only(books)).toMatchObject({ state: "confirmed", version: 2 });
  });

  it("takes an identifier given by mistake away and gives it to its holder, the second change seeing the first", () => {
    const mistaken: Books = {
      ...start(),
      people: [{ ...contractor, identifiers: [contractorChat, depotName] }, depot],
    };
    const moving: readonly Change[] = [
      { kind: "remove-identifier", person: "contractor", identifier: depotName },
      { kind: "add-identifier", person: "depot", identifier: depotName },
    ];

    expect(accepted(deciding(proposedIn(mistaken, moving), "confirm")).people).toEqual([
      contractor,
      { ...depot, identifiers: [depotTax, depotName] },
    ]);
    expect(deciding(proposedIn(mistaken, [...moving].reverse()), "confirm")).toEqual(
      changeRefused(0, { reason: "identifier-taken", identifier: depotName, person: "contractor" }),
    );
  });

  it("renames a person, who keeps their identifiers", () => {
    const renaming: Change = {
      kind: "rename-person",
      person: "depot",
      replaces: depot.name,
      name: "Depósito Inventado",
    };

    expect(accepted(deciding(proposedIn(known(), [renaming]), "confirm")).people).toEqual([
      contractor,
      { ...depot, name: "Depósito Inventado" },
    ]);
  });

  it("records a payment, a person and the payment's job in one decision, each change seeing those before it", () => {
    const cash = paid("cash", 250, { job: undefined, origin: "statement" });
    const books = accepted(
      deciding(
        proposedIn(known(), [
          { kind: "record-payment", payment: cash },
          { kind: "record-person", person: client },
          { kind: "assign-job", payment: "cash", job: "kitchen" },
          { kind: "add-identifier", person: "client", identifier: clientTax },
        ]),
        "confirm",
      ),
    );

    expect(books.ledger.payments).toEqual([transfer(), { ...cash, job: "kitchen" }]);
    expect(books.people).toEqual([contractor, depot, { ...client, identifiers: [clientChat, clientTax] }]);
    expect(books.bank).toBe(known().bank);
  });

  it.each(["reject", "defer"] as const)("changes neither the ledger nor the people on a decision to %s", (action) => {
    const suggestion = proposedIn(known(), [
      { kind: "record-payment", payment: paid("cash", 250) },
      { kind: "rename-person", person: "depot", replaces: depot.name, name: "Outro Nome" },
    ]);
    const books = accepted(deciding(suggestion, action));

    expect(books.ledger).toBe(suggestion.ledger);
    expect(books.people).toBe(suggestion.people);
    expect(only(books).decisions).toHaveLength(1);
  });

  it("applies a correction's own changes to the people, in order, in place of the suggested ones", () => {
    const suggested: readonly Change[] = [
      { kind: "rename-person", person: "depot", replaces: depot.name, name: "Nome Sugerido" },
    ];
    const books = accepted(
      deciding(proposedIn(known(), suggested), "correct", "who-is-who", [
        { kind: "record-person", person: { ...client, identifiers: [] } },
        { kind: "add-identifier", person: "client", identifier: clientTax },
      ]),
    );

    expect(books.people).toEqual([contractor, depot, { ...client, identifiers: [clientTax] }]);
    expect(only(books)).toMatchObject({ state: "corrected", changes: suggested });
  });

  /** The people as the core's function for `change` makes them, or why not. */
  function madeBy(people: People, change: PeopleChange): Outcome<People, PeopleRefusal> {
    switch (change.kind) {
      case "record-person":
        return recordPerson(people, change.person);
      case "add-identifier":
        return addIdentifier(people, change.person, change.identifier);
      case "remove-identifier":
        return removeIdentifier(people, change.person, change.identifier);
      case "rename-person":
        return renameFrom(people, change.person, change.replaces, change.name);
    }
  }

  /** The people after each change in turn, or the first change refused, by its index, and why. */
  function inOrder(
    people: People,
    changes: readonly PeopleChange[],
  ): Outcome<People, { readonly index: number; readonly refusal: PeopleRefusal }> {
    let current = people;
    for (const [index, change] of changes.entries()) {
      const outcome = madeBy(current, change);
      if (!outcome.ok) {
        return refused({ index, refusal: outcome.refusal });
      }
      current = outcome.value;
    }
    return { ok: true, value: current };
  }

  it("gives exactly the people the core's functions give in order, or is refused at the first change they refuse", () => {
    const ids = fc.constantFrom("contractor", "depot", "client");
    const identifier = fc.constantFrom<Identifier>(contractorChat, clientChat, depotName, depotTax, {
      kind: "name",
      value: "Not A Key",
    });
    const name = fc.constantFrom("Pessoa Inventada", " ");
    const change: fc.Arbitrary<PeopleChange> = fc.oneof(
      fc
        .record({ id: ids, name, identifiers: fc.array(identifier, { maxLength: 2 }) })
        .map((person) => ({ kind: "record-person" as const, person })),
      fc.record({
        kind: fc.constantFrom("add-identifier" as const, "remove-identifier" as const),
        person: ids,
        identifier,
      }),
      fc.record({
        kind: fc.constant("rename-person" as const),
        person: ids,
        replaces: fc.constantFrom(contractor.name, depot.name, "Pessoa Inventada"),
        name,
      }),
    );

    fc.assert(
      fc.property(fc.array(change, { minLength: 1, maxLength: 5 }), (changes) => {
        const books = proposedIn(known(), changes);
        const expected = inOrder(books.people, changes);
        const outcome = deciding(books, "confirm");

        if (expected.ok) {
          expect(accepted(outcome).people).toEqual(expected.value);
          expect(accepted(outcome).ledger).toBe(books.ledger);
        } else {
          expect(outcome).toEqual(changeRefused(expected.refusal.index, expected.refusal.refusal));
        }
      }),
    );
  });
});

describe("accept-proposal-people-whole-or-none: a change refused by the ledger or the people refuses the whole decision", () => {
  it("refuses giving an identifier someone else holds by then, naming the change and the holder, and changes nothing", () => {
    const both = proposedIn(
      proposedIn(known(), [{ kind: "add-identifier", person: "depot", identifier: depotName }], "to-depot"),
      [
        { kind: "rename-person", person: "contractor", replaces: contractor.name, name: "Empreiteiro Renomeado" },
        { kind: "add-identifier", person: "contractor", identifier: depotName },
      ],
      "to-contractor",
    );
    const books = accepted(deciding(both, "confirm", "to-depot"));
    const before = structuredClone(books);

    expect(deciding(books, "confirm", "to-contractor")).toEqual(
      changeRefused(1, { reason: "identifier-taken", identifier: depotName, person: "depot" }),
    );
    expect(books).toEqual(before);

    const rejected = accepted(deciding(books, "reject", "to-contractor"));

    expect(rejected.people).toBe(books.people);
    expect(rejected.ledger).toBe(books.ledger);
    expect(rejected.proposals.map((each) => [each.id, each.state, each.version])).toEqual([
      ["to-depot", "confirmed", 2],
      ["to-contractor", "rejected", 2],
    ]);
  });

  it("refuses a payment and a person whose identifier the depot holds whole, so the payment is not recorded", () => {
    const books = proposedIn(known(), [
      { kind: "record-payment", payment: paid("cash", 250) },
      { kind: "record-person", person: { ...client, identifiers: [clientChat, depotTax] } },
    ]);
    const before = structuredClone(books);

    expect(deciding(books, "confirm")).toEqual(
      changeRefused(1, { reason: "identifier-taken", identifier: depotTax, person: "depot" }),
    );
    expect(books).toEqual(before);

    const corrected = accepted(
      deciding(books, "correct", "who-is-who", [{ kind: "record-payment", payment: paid("cash", 250) }]),
    );

    expect(corrected.ledger.payments).toEqual([transfer(), paid("cash", 250)]);
    expect(corrected.people).toBe(books.people);
  });

  it("refuses a person and the allocations of the transfer whole when the ledger refuses one", () => {
    const books = proposedIn(known(), [
      { kind: "record-person", person: client },
      { kind: "allocate", allocation: allocation(transfer(), gravel(), 480) },
      { kind: "allocate", allocation: allocation(transfer(), sand(), 320.01) },
    ]);

    expect(deciding(books, "confirm")).toEqual(
      changeRefused(2, { reason: "exceeds-available", available: reais(320) }),
    );
  });

  it("refuses a correction whose own changes the people refuse, naming the change and why", () => {
    const suggestion = proposedIn(known(), [
      { kind: "rename-person", person: "depot", replaces: depot.name, name: "Nome Sugerido" },
    ]);
    const removedTwice: readonly Change[] = [
      { kind: "remove-identifier", person: "depot", identifier: depotTax },
      { kind: "remove-identifier", person: "depot", identifier: depotTax },
    ];

    expect(deciding(suggestion, "correct", "who-is-who", removedTwice)).toEqual(
      changeRefused(1, { reason: "identifier-not-held", identifier: depotTax, person: "depot" }),
    );
    expect(
      deciding(suggestion, "correct", "who-is-who", [
        { kind: "rename-person", person: "client", replaces: "Cliente Inventado", name: "Cliente" },
      ]),
    ).toEqual(changeRefused(0, { reason: "unknown-person", person: "client" }));
    expect(
      deciding(suggestion, "correct", "who-is-who", [{ kind: "record-person", person: { ...depot, identifiers: [] } }]),
    ).toEqual(changeRefused(0, { reason: "repeated-person", person: "depot" }));
  });
});

// Undoing: a decision is never erased, so taking one back is a decision of its own, kept in the history, which takes
// back what the last decision applied, or nothing, and leaves the proposal waiting again.

/** A decision on the proposal `proposal` at `version`, under the id `id`: an undo unless `action` says otherwise. */
const on = (proposal: string, version: number, id: string, action: Action = "undo"): Command =>
  action === "correct"
    ? { ...command(id, action, version, []), proposal }
    : { ...command(id, action, version), proposal };

/** The books after each decision in turn, each expected to be accepted. */
const decidedIn = (books: Books, ...commands: readonly Command[]) =>
  commands.reduce((current, each) => accepted(decide(current, each)), books);

/** The proposal `id` of `books`. */
const proposalIn = (books: Books, id: string): Proposal => {
  const found = books.proposals.find((each) => each.id === id);
  if (found === undefined) {
    throw new Error(`no proposal ${id}`);
  }
  return found;
};

const cementItem = perTest(() =>
  bought("cement-receipt", 150, { description: "Cimento 50 kg", evidence: [hashOf(4)] }),
);
const cementOwed = perTest(() => owed("cement", 150, { purpose: { kind: "reimbursement", item: "cement-receipt" } }));

/** The invented Friday with the people known, and the suggestion of recording the cement's receipt as `item`. */
const cementSuggested = perTest(() => proposedIn(known(), [{ kind: "record-item", item: cementItem() }], "item"));

/** The refusal of an undo whose reverse of the change at `index` was refused, and why. */
const reverseRefused = (index: number, refusal: unknown) => ({
  ok: false,
  refusal: { reason: "reverse-refused", index, refusal },
});

describe("accept-undo-is-a-decision: undoing takes back what the last decision applied, and is kept in the history", () => {
  it("takes the item a confirmation recorded out, the proposal waiting again two versions on with both decisions kept", () => {
    const confirmed = decidedIn(cementSuggested(), on("item", 1, "click-1", "confirm"));
    const undone = decidedIn(confirmed, on("item", 2, "click-2"));

    expect(confirmed.ledger.items).toEqual([gravelReceipt(), sandReceipt(), cementItem()]);
    expect(undone.ledger).toEqual(cementSuggested().ledger);
    expect(undone.people).toEqual(cementSuggested().people);
    expect(proposalIn(undone, "item")).toEqual({
      id: "item",
      state: "suggested",
      version: 3,
      changes: [{ kind: "record-item", item: cementItem() }],
      decisions: [on("item", 1, "click-1", "confirm"), on("item", 2, "click-2")],
    });
  });

  it("takes back a correction's own changes, not the suggested ones", () => {
    const lime = bought("lime-receipt", 90);
    const corrected = decidedIn(cementSuggested(), {
      ...command("click-1", "correct", 1, [{ kind: "record-item", item: lime }]),
      proposal: "item",
    });
    const undone = decidedIn(corrected, on("item", 2, "click-2"));

    expect(corrected.ledger.items).toEqual([gravelReceipt(), sandReceipt(), lime]);
    expect(undone.ledger).toEqual(cementSuggested().ledger);
    expect(proposalIn(undone, "item").state).toBe("suggested");
  });

  it("takes back each change in the opposite order: the identifier given to a person, then the person", () => {
    const books = proposedIn(start(), [
      { kind: "record-person", person: depot },
      { kind: "add-identifier", person: "depot", identifier: depotName },
    ]);
    const confirmed = decidedIn(books, on("who-is-who", 1, "click-1", "confirm"));

    expect(confirmed.people).toEqual([{ ...depot, identifiers: [depotTax, depotName] }]);
    expect(decidedIn(confirmed, on("who-is-who", 2, "click-2")).people).toEqual([]);
  });

  it("takes back a rename, giving the person the name it replaced, who keeps their identifiers", () => {
    const books = proposedIn(known(), [
      { kind: "rename-person", person: "depot", replaces: depot.name, name: "Depósito Novo" },
    ]);
    const confirmed = decidedIn(books, on("who-is-who", 1, "click-1", "confirm"));
    const undone = decidedIn(confirmed, on("who-is-who", 2, "click-2"));

    expect(confirmed.people).toEqual([contractor, { ...depot, name: "Depósito Novo" }]);
    expect(undone.people).toEqual([contractor, depot]);
  });

  it("takes back an identifier given to someone recorded, who keeps the rest", () => {
    const books = proposedIn(known(), [{ kind: "add-identifier", person: "depot", identifier: depotName }]);
    const undone = decidedIn(books, on("who-is-who", 1, "click-1", "confirm"), on("who-is-who", 2, "click-2"));

    expect(undone.people).toEqual([contractor, depot]);
  });

  it.each(["reject", "defer"] as const)(
    "takes nothing back after a decision to %s, and the proposal waits again",
    (action) => {
      const decided = decidedIn(cementSuggested(), on("item", 1, "click-1", action));
      const undone = decidedIn(decided, on("item", 2, "click-2"));

      expect(undone.ledger).toBe(decided.ledger);
      expect(undone.people).toBe(decided.people);
      expect(proposalIn(undone, "item")).toMatchObject({ state: "suggested", version: 3 });
      expect(proposalIn(undone, "item").decisions.map((each) => each.action)).toEqual([action, "undo"]);
    },
  );

  it("takes nothing back of a proposal whose changes have no reverse, once rejected or left for later", () => {
    for (const action of ["reject", "defer"] as const) {
      const decided = decidedIn(suggested(), on("covers-both", 1, "click-1", action));

      expect(proposalIn(decidedIn(decided, on("covers-both", 2, "click-2")), "covers-both").state).toBe("suggested");
    }
  });

  it("lets the proposal be decided again, and that decision undone again, each kept in the history", () => {
    const books = decidedIn(
      cementSuggested(),
      on("item", 1, "click-1", "confirm"),
      on("item", 2, "click-2"),
      on("item", 3, "click-3", "confirm"),
    );

    expect(books.ledger.items).toEqual([gravelReceipt(), sandReceipt(), cementItem()]);

    const again = decidedIn(
      books,
      on("item", 4, "click-4"),
      on("item", 5, "click-5", "reject"),
      on("item", 6, "click-6"),
    );

    expect(again.ledger).toEqual(cementSuggested().ledger);
    expect(proposalIn(again, "item")).toMatchObject({ state: "suggested", version: 7 });
    expect(proposalIn(again, "item").decisions.map((each) => each.action)).toEqual([
      "confirm",
      "undo",
      "confirm",
      "undo",
      "reject",
      "undo",
    ]);
  });

  it("changes nothing when the same undo arrives again, and refuses one made against an earlier version", () => {
    const undone = decidedIn(cementSuggested(), on("item", 1, "click-1", "confirm"), on("item", 2, "click-2"));

    expect(accepted(decide(undone, on("item", 2, "click-2")))).toBe(undone);
    expect(accepted(decide(undone, on("item", 9, "click-2")))).toBe(undone);
    expect(decide(decidedIn(cementSuggested(), on("item", 1, "click-1", "confirm")), on("item", 1, "click-2"))).toEqual(
      {
        ok: false,
        refusal: { reason: "stale-version", current: 2 },
      },
    );
  });

  it("refuses an undo of a proposal never decided, or one whose last decision is an undo, as not allowed", () => {
    const undone = decidedIn(cementSuggested(), on("item", 1, "click-1", "confirm"), on("item", 2, "click-2"));
    const notAllowed = { ok: false, refusal: { reason: "not-allowed", state: "suggested", action: "undo" } };

    expect(decide(cementSuggested(), on("item", 1, "click-1"))).toEqual(notAllowed);
    expect(decide(undone, on("item", 3, "click-3"))).toEqual(notAllowed);
    expect(decide(undone, on("absent", 1, "click-1"))).toEqual({
      ok: false,
      refusal: { reason: "unknown-proposal", id: "absent" },
    });
  });

  it("leaves every other proposal as it was", () => {
    const two = proposedIn(
      cementSuggested(),
      [{ kind: "rename-person", person: "depot", replaces: depot.name, name: "Outro" }],
      "other",
    );
    const undone = decidedIn(two, on("item", 1, "click-1", "confirm"), on("item", 2, "click-2"));

    expect(proposalIn(undone, "other")).toBe(proposalIn(two, "other"));
  });

  it("says, without deciding anything, whether the last decision can be undone now, as decide would answer", () => {
    const confirmed = decidedIn(cementSuggested(), on("item", 1, "click-1", "confirm"));

    expect(undoRefusal(confirmed, "item")).toBeUndefined();
    expect(undoRefusal(cementSuggested(), "item")).toEqual({
      reason: "not-allowed",
      state: "suggested",
      action: "undo",
    });
    expect(undoRefusal(confirmed, "absent")).toEqual({ reason: "unknown-proposal", id: "absent" });
    const refunding = proposedIn(
      confirmed,
      [{ kind: "refund", refund: { id: "back", payment: "transfer", amount: reais(10) } }],
      "refund",
    );
    expect(undoRefusal(decidedIn(refunding, on("refund", 1, "click-2", "confirm")), "refund")).toEqual({
      reason: "no-reverse",
      index: 0,
      kind: "refund",
    });
  });
});

describe("accept-undo-refused-when-rested-on: an undo is refused, changing nothing, when something rests on what it takes back", () => {
  /** `books` with the proposal `id` confirmed by a decision under the id `click` at version 1. */
  const confirmedIn = (books: Books, id: string, click = `confirm-${id}`) =>
    decidedIn(books, on(id, 1, click, "confirm"));

  /** The undo of the proposal `id`, at the version kept, on `books`; refused, and `books` the same after it. */
  const refusedUndo = (books: Books, id: string) => {
    const before = structuredClone(books);
    const outcome = decide(books, on(id, proposalIn(books, id).version, "undo-click"));

    expect(books).toEqual(before);
    expect(outcome.ok).toBe(false);
    expect(undoRefusal(books, id)).toEqual(outcome.ok ? undefined : outcome.refusal);
    return outcome;
  };

  it("refuses to take out an item a reimbursement recorded since points at", () => {
    const recorded = confirmedIn(cementSuggested(), "item");
    const books = confirmedIn(
      proposedIn(recorded, [{ kind: "record-obligation", obligation: cementOwed() }], "repay"),
      "repay",
    );

    expect(refusedUndo(books, "item")).toEqual(
      reverseRefused(0, { reason: "item-rested-on", item: "cement-receipt", obligation: "cement" }),
    );
  });

  it("accept-obligation-removed: takes out an item and the reimbursement of the same proposal that points at it, the reimbursement first", () => {
    const books = confirmedIn(
      proposedIn(start(), [
        { kind: "record-item", item: cementItem() },
        { kind: "record-obligation", obligation: cementOwed() },
      ]),
      "who-is-who",
    );
    const undone = decidedIn(books, on("who-is-who", 2, "undo-click"));

    expect(books.ledger.obligations).toContainEqual(cementOwed());
    expect(undone.ledger).toEqual(start().ledger);
  });

  it("accept-obligation-removed: refuses to take out an obligation an allocation recorded since names, or one changed or gone", () => {
    const owing = owed("wall", 250, { debtor: "client", creditor: ownSide });
    const recorded = confirmedIn(
      proposedIn({ ...start(), ledger: ledgerOf([paid("cash", 250, { job: "kitchen" })], []) }, [
        { kind: "record-obligation", obligation: owing },
      ]),
      "who-is-who",
    );
    const allocated = confirmedIn(
      proposedIn(recorded, [{ kind: "allocate", allocation: allocation(paid("cash", 250), owing, 100) }], "allocate"),
      "allocate",
    );
    const changed = { ...recorded, ledger: { ...recorded.ledger, obligations: [{ ...owing, amount: reais(251) }] } };

    expect(refusedUndo(allocated, "who-is-who")).toEqual(
      reverseRefused(0, { reason: "obligation-rested-on", obligation: "wall", allocation: "cash-to-wall" }),
    );
    expect(refusedUndo(changed, "who-is-who")).toEqual(
      reverseRefused(0, { reason: "obligation-changed", obligation: "wall" }),
    );
    expect(refusedUndo({ ...recorded, ledger: emptyLedger }, "who-is-who")).toEqual(
      reverseRefused(0, { reason: "unknown-obligation", id: "wall" }),
    );
  });

  it("refuses to take out an item the ledger no longer holds", () => {
    const books = confirmedIn(cementSuggested(), "item");

    expect(refusedUndo({ ...books, ledger: start().ledger }, "item")).toEqual(
      reverseRefused(0, { reason: "unknown-item", id: "cement-receipt" }),
    );
  });

  /** The books with the depot recorded by the proposal `record`, confirmed. */
  const depotRecorded = perTest(() =>
    confirmedIn(proposedIn(start(), [{ kind: "record-person", person: depot }], "record"), "record"),
  );

  it("refuses to take back a rename once another rename came after it, until that one is taken back", () => {
    const renaming = (id: string, replaces: string, name: string) => (books: Books) =>
      confirmedIn(proposedIn(books, [{ kind: "rename-person", person: "depot", replaces, name }], id), id);
    const books = renaming(
      "second",
      "Depósito Novo",
      "Depósito Outro",
    )(renaming("first", depot.name, "Depósito Novo")(known()));

    expect(refusedUndo(books, "first")).toEqual(reverseRefused(0, { reason: "name-changed", person: "depot" }));
    expect(decidedIn(books, on("second", 2, "undo-2"), on("first", 2, "undo-1")).people).toEqual([contractor, depot]);
  });

  it("refuses to confirm a rename of a person who no longer has the name it replaces, naming the change", () => {
    const books = proposedIn(known(), [
      { kind: "rename-person", person: "depot", replaces: "Depósito Antigo", name: "Depósito Novo" },
    ]);

    expect(deciding(books, "confirm")).toEqual(changeRefused(0, { reason: "name-changed", person: "depot" }));
  });

  it("refuses to take out a person a rename in force names, naming that proposal", () => {
    const books = confirmedIn(
      proposedIn(
        depotRecorded(),
        [{ kind: "rename-person", person: "depot", replaces: depot.name, name: "Depósito Novo" }],
        "rename",
      ),
      "rename",
    );

    expect(refusedUndo(books, "record")).toEqual(
      reverseRefused(0, { reason: "person-referred-to", person: "depot", proposal: "rename" }),
    );
    expect(decidedIn(books, on("rename", 2, "undo-rename"), on("record", 2, "undo-record")).people).toEqual([]);
  });

  it("refuses to take out a person another decision gave an identifier since, naming that proposal", () => {
    const books = confirmedIn(
      proposedIn(depotRecorded(), [{ kind: "add-identifier", person: "depot", identifier: depotName }], "give"),
      "give",
    );

    expect(refusedUndo(books, "record")).toEqual(
      reverseRefused(0, { reason: "person-referred-to", person: "depot", proposal: "give" }),
    );
  });

  it("refuses to take out a person a decision named, even one that left them as they were recorded", () => {
    const books = confirmedIn(
      proposedIn(
        depotRecorded(),
        [
          { kind: "add-identifier", person: "depot", identifier: depotName },
          { kind: "remove-identifier", person: "depot", identifier: depotName },
          { kind: "rename-person", person: "depot", replaces: depot.name, name: depot.name },
        ],
        "touch",
      ),
      "touch",
    );

    expect(books.people).toEqual([depot]);
    expect(refusedUndo(books, "record")).toEqual(
      reverseRefused(0, { reason: "person-referred-to", person: "depot", proposal: "touch" }),
    );
  });

  it("refuses to take out a person a correction's own changes named, and not for the changes it set aside", () => {
    const naming = proposedIn(
      depotRecorded(),
      [{ kind: "rename-person", person: "client", replaces: "Cliente Inventado", name: "Outro" }],
      "fix",
    );
    const corrected = (changes: readonly Change[]) =>
      decidedIn(naming, { ...command("fix-1", "correct", 1, changes), proposal: "fix" });
    const renamed = corrected([
      { kind: "rename-person", person: "depot", replaces: depot.name, name: "Depósito Renomeado" },
    ]);

    expect(refusedUndo(renamed, "record")).toEqual(
      reverseRefused(0, { reason: "person-referred-to", person: "depot", proposal: "fix" }),
    );

    const elsewhere = proposedIn(
      depotRecorded(),
      [{ kind: "rename-person", person: "depot", replaces: depot.name, name: "Outro" }],
      "fix",
    );
    const aside = decidedIn(elsewhere, {
      ...command("fix-1", "correct", 1, [{ kind: "record-person", person: client }]),
      proposal: "fix",
    });

    expect(accepted(decide(aside, on("record", 2, "undo-click"))).people).toEqual([client]);
  });

  it("takes out a person whom only proposals not in force name: waiting, rejected, left for later or undone", () => {
    const naming = (books: Books, id: string) =>
      proposedIn(books, [{ kind: "add-identifier", person: "depot", identifier: depotName }], id);
    const books = decidedIn(
      naming(naming(naming(naming(depotRecorded(), "waiting"), "rejected"), "later"), "undone"),
      on("rejected", 1, "reject-1", "reject"),
      on("later", 1, "later-1", "defer"),
      on("undone", 1, "undone-1", "confirm"),
      on("undone", 2, "undone-2"),
    );

    expect(books.people).toEqual([depot]);
    expect(accepted(decide(books, on("record", 2, "undo-click"))).people).toEqual([]);
  });

  it("takes out a person when a decision in force names only someone else, or no one", () => {
    const books = confirmedIn(
      proposedIn(
        { ...depotRecorded(), people: [contractor, depot] },
        [
          { kind: "rename-person", person: "contractor", replaces: contractor.name, name: "Empreiteiro Renomeado" },
          { kind: "record-payment", payment: paid("cash", 250) },
        ],
        "elsewhere",
      ),
      "elsewhere",
    );

    expect(accepted(decide(books, on("record", 2, "undo-click"))).people).toEqual([
      { ...contractor, name: "Empreiteiro Renomeado" },
    ]);
  });

  it.each<[string, Person]>([
    ["renamed", { ...depot, name: "Depósito Renomeado" }],
    ["holding one identifier more", { ...depot, identifiers: [depotTax, depotName] }],
    ["holding one identifier fewer", { ...depot, identifiers: [] }],
    ["holding another identifier", { ...depot, identifiers: [depotName] }],
  ])("refuses to take out a person kept %s since they were recorded", (_what, kept) => {
    expect(refusedUndo({ ...depotRecorded(), people: [kept] }, "record")).toEqual(
      reverseRefused(0, { reason: "person-changed", person: "depot" }),
    );
  });

  it("refuses to take out a person kept with their identifiers in another order, or a chat sender of another source", () => {
    const both: Person = { ...depot, identifiers: [depotTax, depotName] };
    const recorded = confirmedIn(proposedIn(start(), [{ kind: "record-person", person: both }], "record"), "record");

    expect(refusedUndo({ ...recorded, people: [{ ...both, identifiers: [depotName, depotTax] }] }, "record")).toEqual(
      reverseRefused(0, { reason: "person-changed", person: "depot" }),
    );

    const mason: Person = { id: "mason", name: "Pedreiro Inventado", identifiers: [contractorChat] };
    const chatting = confirmedIn(proposedIn(start(), [{ kind: "record-person", person: mason }], "chat"), "chat");
    const elsewhere = { ...contractorChat, source: "another" } as unknown as Identifier;

    expect(refusedUndo({ ...chatting, people: [{ ...mason, identifiers: [elsewhere] }] }, "chat")).toEqual(
      reverseRefused(0, { reason: "person-changed", person: "mason" }),
    );
  });

  it("refuses to take out a person no longer kept", () => {
    expect(refusedUndo({ ...depotRecorded(), people: [] }, "record")).toEqual(
      reverseRefused(0, { reason: "unknown-person", person: "depot" }),
    );
  });

  it("refuses to take away an identifier the person no longer holds, or a person no longer kept", () => {
    const books = confirmedIn(
      proposedIn(known(), [{ kind: "add-identifier", person: "depot", identifier: depotName }], "give"),
      "give",
    );
    const moved = confirmedIn(
      proposedIn(
        books,
        [
          { kind: "remove-identifier", person: "depot", identifier: depotName },
          { kind: "add-identifier", person: "contractor", identifier: depotName },
        ],
        "move",
      ),
      "move",
    );

    expect(refusedUndo(moved, "give")).toEqual(
      reverseRefused(0, { reason: "identifier-not-held", identifier: depotName, person: "depot" }),
    );
    expect(refusedUndo({ ...books, people: [contractor] }, "give")).toEqual(
      reverseRefused(0, { reason: "unknown-person", person: "depot" }),
    );
  });

  it("takes back all or nothing: a reverse refused leaves what the reverses before it took back in place", () => {
    const books = confirmedIn(
      proposedIn(known(), [
        { kind: "record-item", item: cementItem() },
        { kind: "add-identifier", person: "depot", identifier: depotName },
      ]),
      "who-is-who",
    );
    const restedOn = confirmedIn(
      proposedIn(books, [{ kind: "record-obligation", obligation: cementOwed() }], "repay"),
      "repay",
    );

    expect(refusedUndo(restedOn, "who-is-who")).toEqual(
      reverseRefused(0, { reason: "item-rested-on", item: "cement-receipt", obligation: "cement" }),
    );
    expect(restedOn.people).toEqual([contractor, { ...depot, identifiers: [depotTax, depotName] }]);
  });

  it("names the change refused by its place among the changes the last decision applied", () => {
    const books = confirmedIn(
      proposedIn(known(), [
        { kind: "add-identifier", person: "depot", identifier: depotName },
        { kind: "record-item", item: cementItem() },
        { kind: "add-identifier", person: "contractor", identifier: clientTax },
      ]),
      "who-is-who",
    );

    expect(refusedUndo({ ...books, people: [contractor, depot] }, "who-is-who")).toEqual(
      reverseRefused(2, { reason: "identifier-not-held", identifier: clientTax, person: "contractor" }),
    );
    expect(refusedUndo({ ...books, ledger: start().ledger }, "who-is-who")).toEqual(
      reverseRefused(1, { reason: "unknown-item", id: "cement-receipt" }),
    );
  });
});

describe("accept-undo-payment: undoing takes out a payment recorded and its bank evidence linked, unless something rests on them", () => {
  // The client's R$ 5.000,00 stage of the invented Friday, received on the business's own account and shown by two
  // documents read, recorded and linked to the bank's observation of it in one proposal. Every identifier is invented.
  const saturday = perTest(() => accepted(recordImport(emptyBank, reading("saturday", fridayMovements()))));
  const stageReceived = () => fridayMovements()[1];
  const deposit = perTest(() =>
    paid("deposit", 5000, { receiver: ownSide, job: undefined, documents: [hashOf(2), hashOf(1)] }),
  );
  const depositLink = perTest(
    (): BankEvidence => ({
      id: "deposit-link",
      payment: "deposit",
      source: "saldo",
      transaction: stageReceived().transaction,
    }),
  );
  const recordAndLink = perTest((): readonly Change[] => [
    { kind: "record-payment", payment: deposit() },
    { kind: "link-bank-evidence", evidence: depositLink() },
  ]);
  const paying = perTest(() => proposedIn({ ...known(), bank: saturday() }, recordAndLink(), "payment"));
  const recorded = perTest(() => decidedIn(paying(), on("payment", 1, "confirm-payment", "confirm")));

  /** `books` with the proposal `id` of `changes` suggested and confirmed. */
  const confirmedIn = (books: Books, id: string, changes: readonly Change[]) =>
    decidedIn(proposedIn(books, changes, id), on(id, 1, `confirm-${id}`, "confirm"));

  /** The undo of the proposal `id`, at the version kept, on `books`; refused, and `books` the same after it. */
  const refusedUndo = (books: Books, id: string) => {
    const before = structuredClone(books);
    const outcome = decide(books, on(id, proposalIn(books, id).version, "undo-click"));

    expect(books).toEqual(before);
    expect(outcome.ok).toBe(false);
    expect(undoRefusal(books, id)).toEqual(outcome.ok ? undefined : outcome.refusal);
    return outcome;
  };

  it("takes the link out and then the payment, giving back the ledger exactly, the payment with no evidence", () => {
    const undone = decidedIn(recorded(), on("payment", 2, "undo-payment"));

    expect(recorded().ledger.payments.at(-1)).toEqual(deposit());
    expect(recorded().ledger.bankEvidence).toEqual([depositLink()]);
    expect(bankConfirmation(recorded().ledger, saturday(), "deposit")).toBe("confirmed");
    expect(undone.ledger).toEqual(paying().ledger);
    expect(undone.people).toEqual(paying().people);
    expect(bankConfirmation(undone.ledger, saturday(), "deposit")).toBe("none");
    expect(proposalIn(undone, "payment")).toMatchObject({ state: "suggested", version: 3 });
  });

  it("records them again once the proposal is confirmed again, and undoes that too", () => {
    const again = decidedIn(recorded(), on("payment", 2, "undo-1"), on("payment", 3, "confirm-2", "confirm"));

    expect(again.ledger).toEqual(recorded().ledger);
    expect(decidedIn(again, on("payment", 4, "undo-2")).ledger).toEqual(paying().ledger);
  });

  it("takes back the link alone, the payment recorded by another decision staying with its confirmation none", () => {
    const books = confirmedIn(
      confirmedIn({ ...known(), bank: saturday() }, "record", [{ kind: "record-payment", payment: deposit() }]),
      "link",
      [{ kind: "link-bank-evidence", evidence: depositLink() }],
    );
    const undone = decidedIn(books, on("link", 2, "undo-link"));

    expect(undone.ledger.payments.at(-1)).toEqual(deposit());
    expect(undone.ledger.bankEvidence).toEqual([]);
    expect(bankConfirmation(undone.ledger, saturday(), "deposit")).toBe("none");
  });

  it("refuses, both or neither, a payment whose bank evidence was re-linked since, at the link, the payment kept", () => {
    const reissued = { ...stageReceived(), transaction: "00000000-0000-4000-8000-000000000106" };
    const monday = accepted(
      recordImport(saturday(), reading("monday", [reissued, fridayMovements()[0], fridayMovements()[2]])),
    );
    const replacement: BankEvidence = { ...depositLink(), id: "deposit-link-2", transaction: reissued.transaction };
    const books = confirmedIn({ ...recorded(), bank: monday }, "relink", [
      { kind: "relink-bank-evidence", evidence: replacement, replaces: depositLink().id },
    ]);

    expect(refusedUndo(books, "payment")).toEqual(
      reverseRefused(1, { reason: "evidence-relinked", evidence: "deposit-link", other: "deposit-link-2" }),
    );
    expect(books.ledger.payments.at(-1)).toEqual(deposit());
  });

  it("refuses, both or neither, a payment refunded since, at the payment, after its link was taken out", () => {
    const books = confirmedIn(recorded(), "refund", [
      { kind: "refund", refund: { id: "back", payment: "deposit", amount: reais(100) } },
    ]);

    expect(refusedUndo(books, "payment")).toEqual(
      reverseRefused(0, { reason: "payment-rested-on", payment: "deposit", record: "refund", id: "back" }),
    );
    expect(books.ledger.bankEvidence).toEqual([depositLink()]);
  });

  /** The deposit recorded alone, by the proposal `record`, with its job confirmed to the kitchen. */
  const recordedAlone = perTest(() =>
    confirmedIn({ ...known(), bank: saturday() }, "record", [
      { kind: "record-payment", payment: { ...deposit(), job: "kitchen" } },
    ]),
  );

  it.each<[string, () => readonly Change[], unknown]>([
    [
      "an allocation in force",
      () => [{ kind: "allocate", allocation: allocation({ ...deposit(), job: "kitchen" }, owed("stage", 5000), 100) }],
      { reason: "payment-rested-on", payment: "deposit", record: "allocation", id: "deposit-to-stage" },
    ],
    [
      "an allocation withdrawn, which the ledger keeps as its history",
      () => [
        { kind: "allocate", allocation: allocation({ ...deposit(), job: "kitchen" }, owed("stage", 5000), 100) },
        { kind: "withdraw", allocation: "deposit-to-stage" },
      ],
      { reason: "payment-rested-on", payment: "deposit", record: "allocation", id: "deposit-to-stage" },
    ],
    [
      "a bank evidence linked by another decision",
      () => [{ kind: "link-bank-evidence", evidence: depositLink() }],
      { reason: "payment-rested-on", payment: "deposit", record: "bank-evidence", id: "deposit-link" },
    ],
  ])("refuses to take out a payment that %s names", (_what, changes, refusal) => {
    const owing = { ...recordedAlone(), ledger: { ...recordedAlone().ledger, obligations: [owed("stage", 5000)] } };
    const books = confirmedIn(owing, "rest", changes());

    expect(refusedUndo(books, "record")).toEqual(reverseRefused(0, refusal));
  });

  it("refuses to take out a payment whose job was confirmed since, or one the ledger no longer holds", () => {
    const recordedWithoutJob = confirmedIn({ ...known(), bank: saturday() }, "record", [
      { kind: "record-payment", payment: deposit() },
    ]);
    const assigned = confirmedIn(recordedWithoutJob, "job", [
      { kind: "assign-job", payment: "deposit", job: "kitchen" },
    ]);

    expect(refusedUndo(assigned, "record")).toEqual(
      reverseRefused(0, { reason: "payment-changed", payment: "deposit" }),
    );
    expect(refusedUndo({ ...recordedWithoutJob, ledger: known().ledger }, "record")).toEqual(
      reverseRefused(0, { reason: "unknown-payment", id: "deposit" }),
    );
  });

  it("refuses to take out a link the ledger no longer holds", () => {
    const books = { ...recorded(), ledger: { ...recorded().ledger, bankEvidence: [] } };

    expect(refusedUndo(books, "payment")).toEqual(
      reverseRefused(1, { reason: "unknown-evidence", id: "deposit-link" }),
    );
  });

  /** A mason, recorded as a person by the proposal `person`. */
  const mason: Person = { id: "mason", name: "Pedreiro Inventado", identifiers: [clientTax] };
  const masonRecorded = perTest(() =>
    confirmedIn({ ...known(), bank: saturday() }, "person", [{ kind: "record-person", person: mason }]),
  );

  it.each<[string, () => Change, unknown]>([
    [
      "the payer of a payment",
      () => ({ kind: "record-payment", payment: paid("cash", 250, { payer: "mason", receiver: ownSide }) }),
      { record: "payment", id: "cash" },
    ],
    [
      "the receiver of a payment",
      () => ({ kind: "record-payment", payment: paid("cash", 250, { payer: ownSide, receiver: "mason" }) }),
      { record: "payment", id: "cash" },
    ],
    [
      "the debtor of an obligation",
      () => ({ kind: "record-obligation", obligation: owed("wall", 250, { debtor: "mason", creditor: ownSide }) }),
      { record: "obligation", id: "wall" },
    ],
    [
      "the creditor of an obligation",
      () => ({ kind: "record-obligation", obligation: owed("wall", 250, { debtor: ownSide, creditor: "mason" }) }),
      { record: "obligation", id: "wall" },
    ],
  ])("refuses to take out a person who is %s the ledger holds, naming it", (_what, change, record) => {
    const books = confirmedIn(masonRecorded(), "naming", [change()]);

    expect(refusedUndo(books, "person")).toEqual(
      reverseRefused(0, { reason: "person-rested-on", person: "mason", ...(record as object) }),
    );
  });

  it("asks the ledger, so a party is found however it came to be recorded, the payment before the obligation", () => {
    const ledger = ledgerOf(
      [paid("cash", 250, { payer: "mason", receiver: ownSide })],
      [owed("wall", 250, { debtor: "mason", creditor: ownSide })],
    );

    expect(refusedUndo({ ...masonRecorded(), ledger }, "person")).toEqual(
      reverseRefused(0, { reason: "person-rested-on", person: "mason", record: "payment", id: "cash" }),
    );
  });

  it("takes out a person and the payment naming them that one proposal recorded, the payment first", () => {
    const changes: readonly Change[] = [
      { kind: "record-person", person: mason },
      { kind: "record-payment", payment: paid("cash", 250, { payer: "mason", receiver: ownSide }) },
    ];
    const books = confirmedIn({ ...known(), bank: saturday() }, "both", changes);
    const undone = decidedIn(books, on("both", 2, "undo-both"));

    expect(books.people).toEqual([contractor, depot, mason]);
    expect(undone.people).toEqual(known().people);
    expect(undone.ledger).toEqual(known().ledger);
  });

  it("takes out a person when the ledger names only someone else, or the business's own side", () => {
    const books = confirmedIn(masonRecorded(), "elsewhere", [
      { kind: "record-payment", payment: paid("cash", 250, { payer: "depot", receiver: ownSide }) },
    ]);

    expect(accepted(decide(books, on("person", 2, "undo-person"))).people).toEqual(known().people);
  });
});

/** The parties of the payment or the obligation `change` records; none for any other change. */
function partiesOf(change: Change): readonly string[] {
  switch (change.kind) {
    case "record-payment":
      return [change.payment.payer, change.payment.receiver];
    case "record-obligation":
      return [change.obligation.debtor, change.obligation.creditor];
    default:
      return [];
  }
}

/** One change of each kind there is, by its kind; the reverse of none of them is tried here. */
function oneOfEachKind(): Readonly<Record<Change["kind"], Change>> {
  const evidence: BankEvidence = { id: "evidence", payment: "transfer", source: "saldo", transaction: "t-1" };
  return {
    "record-item": { kind: "record-item", item: cementItem() },
    "record-payment": { kind: "record-payment", payment: paid("cash", 250) },
    "record-obligation": { kind: "record-obligation", obligation: owed("stage", 500) },
    allocate: { kind: "allocate", allocation: allocation(transfer(), gravel(), 480) },
    "assign-job": { kind: "assign-job", payment: "transfer", job: "kitchen" },
    withdraw: { kind: "withdraw", allocation: "transfer-to-gravel" },
    refund: { kind: "refund", refund: { id: "back", payment: "transfer", amount: reais(100) } },
    "link-bank-evidence": { kind: "link-bank-evidence", evidence },
    "relink-bank-evidence": { kind: "relink-bank-evidence", evidence, replaces: "earlier" },
    "record-person": { kind: "record-person", person: client },
    "add-identifier": { kind: "add-identifier", person: "depot", identifier: depotName },
    "remove-identifier": { kind: "remove-identifier", person: "depot", identifier: depotTax },
    "rename-person": { kind: "rename-person", person: "depot", replaces: depot.name, name: "Depósito Renomeado" },
  };
}

/** The kinds of change that have a reverse. */
const reversibleKinds = [
  "record-item",
  "record-payment",
  "record-obligation",
  "allocate",
  "assign-job",
  "link-bank-evidence",
  "record-person",
  "add-identifier",
  "rename-person",
] as const satisfies readonly Change["kind"][];

/** Every other kind of change, which has no reverse; the type below fails to check when one is left out. */
const irreversibleKinds = [
  "withdraw",
  "refund",
  "relink-bank-evidence",
  "remove-identifier",
] as const satisfies readonly Change["kind"][];
const everyKindListed: Readonly<
  Record<Exclude<Change["kind"], (typeof irreversibleKinds)[number] | (typeof reversibleKinds)[number]>, never>
> = {};

describe("accept-undo-no-reverse: an undo that would need the reverse of a change that has none is refused whole", () => {
  /** `changes` confirmed as one proposal, as kept whatever the ledger and the people would say of them. */
  const confirmedAs = (changes: readonly Change[]): Books => ({
    ...known(),
    proposals: [
      {
        id: "p",
        state: "confirmed",
        version: 2,
        changes,
        decisions: [{ ...command("confirm-1", "confirm"), proposal: "p" }],
      },
    ],
  });

  it.each(irreversibleKinds)(
    "refuses to undo a confirmation that made a change of the kind %s, by its place and kind, and changes nothing",
    (kind) => {
      const books = confirmedAs([oneOfEachKind()["record-item"], oneOfEachKind()[kind]]);
      const before = structuredClone(books);
      const refusal = { reason: "no-reverse", index: 1, kind };

      expect(decide(books, on("p", 2, "undo-click"))).toEqual({ ok: false, refusal });
      expect(undoRefusal(books, "p")).toEqual(refusal);
      expect(books).toEqual(before);
    },
  );

  it("accept-allocation-removed: has a reverse for recording an item, a payment, an obligation or a person, putting a payment towards an obligation, confirming a payment's job, linking bank evidence, giving an identifier and renaming a person, and for no other kind", () => {
    expect(everyKindListed).toEqual({});
    expect([...reversibleKinds, ...irreversibleKinds].toSorted()).toEqual(Object.keys(oneOfEachKind()).toSorted());
    for (const [kind, change] of Object.entries(oneOfEachKind())) {
      const refusal = undoRefusal(confirmedAs([change]), "p");

      expect(refusal?.reason === "no-reverse").toBe(!(reversibleKinds as readonly string[]).includes(change.kind));
      expect(change.kind).toBe(kind);
    }
  });

  it("names the first change with no reverse, before any reverse is tried", () => {
    const changes = oneOfEachKind();

    expect(undoRefusal(confirmedAs([changes.withdraw, changes.refund]), "p")).toEqual({
      reason: "no-reverse",
      index: 0,
      kind: "withdraw",
    });
    expect(undoRefusal({ ...confirmedAs([changes["record-item"], changes.refund]), ledger: emptyLedger }, "p")).toEqual(
      { reason: "no-reverse", index: 1, kind: "refund" },
    );
  });
});

describe("accept-undo-is-a-decision: for any books and any proposal they can decide", () => {
  const ids = fc.constantFrom("contractor", "depot", "client");
  const identifier = fc.constantFrom<Identifier>(contractorChat, clientChat, depotName, depotTax, clientTax);
  const payments = fc.constantFrom("cash", "deposit");
  const reversibleChange: fc.Arbitrary<Change> = fc.oneof(
    fc
      .record({
        id: ids,
        name: fc.constantFrom("Pessoa Inventada", "Outra Pessoa"),
        identifiers: fc.array(identifier, { maxLength: 2 }),
      })
      .map((person) => ({ kind: "record-person" as const, person })),
    fc.record({ kind: fc.constant("add-identifier" as const), person: ids, identifier }),
    fc.record({
      kind: fc.constant("rename-person" as const),
      person: ids,
      replaces: fc.constantFrom(contractor.name, depot.name, "Pessoa Inventada", "Outra Pessoa"),
      name: fc.constantFrom("Pessoa Inventada", "Outra Pessoa", "Nome Novo"),
    }),
    fc
      .record({
        id: fc.constantFrom("cement-receipt", "lime-receipt", "gravel-receipt"),
        amount: fc.integer({ min: 1, max: 900 }),
      })
      .map(({ id, amount }) => ({ kind: "record-item" as const, item: bought(id, amount) })),
    fc
      .record({
        id: payments,
        payer: fc.constantFrom(...["client", "depot", ownSide]),
        receiver: fc.constantFrom(...["contractor", ownSide]),
        amount: fc.constantFrom(800, 5000),
        job: fc.constantFrom("kitchen", undefined),
        documents: fc.uniqueArray(fc.nat(3).map(hashOf), { maxLength: 2 }),
      })
      .map(({ id, amount, ...fields }) => ({ kind: "record-payment" as const, payment: paid(id, amount, fields) })),
    fc
      .record({
        id: fc.constantFrom("first-link", "second-link"),
        payment: payments,
        source: fc.constant("saldo" as const),
        transaction: fc.constantFrom(fridayTransactions.transfer, fridayTransactions.stage),
      })
      .map((evidence) => ({ kind: "link-bank-evidence" as const, evidence })),
    fc
      .record({
        id: fc.constantFrom("stage-owed", "wall-owed"),
        debtor: fc.constantFrom("client", "depot", ownSide),
        creditor: fc.constantFrom("contractor", ownSide),
        amount: fc.constantFrom(150, 5000),
        purpose: fc.constantFrom<Obligation["purpose"]>(
          { kind: "contract" },
          { kind: "service" },
          { kind: "reimbursement", item: "cement-receipt" },
        ),
      })
      .map(({ id, amount, ...fields }) => ({
        kind: "record-obligation" as const,
        obligation: owed(id, amount, fields),
      })),
    fc.record({
      kind: fc.constant("assign-job" as const),
      payment: fc.constantFrom("cash", "deposit", "transfer"),
      job: fc.constantFrom("kitchen", "bathroom"),
    }),
    fc
      .record({
        id: fc.constantFrom("first-part", "second-part"),
        payment: fc.constantFrom("cash", "deposit", "transfer"),
        obligation: fc.constantFrom("stage-owed", "wall-owed", "gravel", "sand"),
        amount: fc.constantFrom(100, 150),
      })
      .map(({ amount, ...fields }) => ({
        kind: "allocate" as const,
        allocation: { ...fields, amount: reais(amount) },
      })),
  );
  const anyChange: fc.Arbitrary<Change> = fc.oneof(
    reversibleChange,
    fc.constantFrom(...reversibleKinds, ...irreversibleKinds).map((kind) => oneOfEachKind()[kind]),
  );
  const someBooks: fc.Arbitrary<Books> = fc
    .record({
      people: fc.subarray([contractor, depot]),
      items: fc.subarray(["cement-receipt", "lime-receipt"]),
      waiting: fc.array(reversibleChange, { minLength: 1, maxLength: 2 }),
    })
    .map(({ people, items, waiting }) => ({
      ...start(),
      ledger: { ...start().ledger, items: [...start().ledger.items, ...items.map((id) => bought(id, 10))] },
      bank: accepted(recordImport(emptyBank, reading("saturday", fridayMovements()))),
      people,
      proposals: [{ id: "waiting", state: "suggested", version: 1, changes: waiting, decisions: [] }],
    }));

  it("gives back, after confirming and undoing, the ledger and the people exactly as they were, the proposal suggested two versions on", () => {
    fc.assert(
      fc.property(someBooks, fc.array(reversibleChange, { minLength: 1, maxLength: 4 }), (start, changes) => {
        const books = proposedIn(start, changes, "p");
        const confirmed = decide(books, on("p", 1, "click-1", "confirm"));
        fc.pre(confirmed.ok);
        const outcome = decide(accepted(confirmed), on("p", 2, "click-2"));
        // When a person's reverse runs, the ledger holds what it held before the proposal and the payments and the
        // obligations the proposal recorded before that person; a person who is a party of one of them is never taken
        // out.
        const partyBefore = (index: number, id: string) =>
          recordOfParty(books.ledger, id) !== undefined ||
          changes.slice(0, index).some((each) => partiesOf(each).includes(id));
        if (changes.some((change, index) => change.kind === "record-person" && partyBefore(index, change.person.id))) {
          expect(outcome).toMatchObject({ ok: false, refusal: { refusal: { reason: "person-rested-on" } } });
          return;
        }
        const undone = accepted(outcome);

        expect(undone.ledger).toEqual(books.ledger);
        expect(undone.people).toEqual(books.people);
        expect(proposalIn(undone, "p")).toEqual({
          ...proposalIn(books, "p"),
          version: 3,
          decisions: [on("p", 1, "click-1", "confirm"), on("p", 2, "click-2")],
        });
        expect(proposalIn(undone, "waiting")).toBe(proposalIn(books, "waiting"));
      }),
    );
  });

  it("gives back, after rejecting or leaving for later and undoing, the same ledger and people, whatever the changes", () => {
    fc.assert(
      fc.property(
        someBooks,
        fc.array(anyChange, { minLength: 1, maxLength: 4 }),
        fc.constantFrom("reject" as const, "defer" as const),
        (start, changes, action) => {
          const books = proposedIn(start, changes, "p");
          const undone = decidedIn(books, on("p", 1, "click-1", action), on("p", 2, "click-2"));

          expect(undone.ledger).toBe(books.ledger);
          expect(undone.people).toBe(books.people);
          expect(proposalIn(undone, "p")).toMatchObject({ state: "suggested", version: 3 });
          expect(proposalIn(undone, "p").decisions).toHaveLength(2);
        },
      ),
    );
  });

  /**
   * The books after `action` on the proposal `id`, at its version, under an id of `index`: unchanged by the decision
   * itself, an undo answered as `undoRefusal` says, and one accepted followed by a second undo that is refused.
   */
  function step(books: Books, action: Action, id: string, index: number): Books {
    const before = structuredClone(books);
    const asked = undoRefusal(books, id);
    const outcome = decide(books, on(id, proposalIn(books, id).version, `step-${index}`, action));

    expect(books).toEqual(before);
    if (action !== "undo") {
      return outcome.ok ? outcome.value : books;
    }
    expect(outcome.ok ? undefined : outcome.refusal).toEqual(asked);
    if (!outcome.ok) {
      return books;
    }
    const refusal: ProposalRefusal = { reason: "not-allowed", state: "suggested", action: "undo" };

    expect(decide(outcome.value, on(id, proposalIn(outcome.value, id).version, `again-${index}`))).toEqual({
      ok: false,
      refusal,
    });
    return outcome.value;
  }

  it("changes nothing on an undo it refuses, answers as undoRefusal says, and refuses a second undo in a row", () => {
    fc.assert(
      fc.property(
        someBooks,
        fc.array(anyChange, { minLength: 1, maxLength: 4 }),
        fc.array(fc.tuple(fc.constantFrom<Action>("confirm", "undo"), fc.constantFrom("p", "waiting")), {
          maxLength: 6,
        }),
        (start, changes, steps) => {
          steps.reduce((books, [action, id], index) => step(books, action, id, index), proposedIn(start, changes, "p"));
        },
      ),
    );
  });
});

describe("accept-allocation-removed: undoing takes back a payment put towards an obligation and its job confirmed, in the reverse order", () => {
  const loose = perTest(() => paid("loose", 800, { job: undefined }));
  const owing = perTest(() => owed("wall", 500));
  const settling = perTest((): readonly Change[] => [
    { kind: "assign-job", payment: "loose", job: "kitchen" },
    { kind: "allocate", allocation: allocation(loose(), owing(), 500) },
  ]);
  const unsettled = perTest(
    (): Books => ({ ledger: ledgerOf([loose()], [owing()]), bank: emptyBank, people: [], proposals: [] }),
  );

  it("takes out the allocation, then the job, giving back the ledger, and both again when confirmed again", () => {
    const confirmed = decidedIn(proposedIn(unsettled(), settling(), "settled"), on("settled", 1, "click-1", "confirm"));
    const undone = decidedIn(confirmed, on("settled", 2, "click-2"));
    const again = decidedIn(undone, on("settled", 3, "click-3", "confirm"));

    expect(confirmed.ledger.payments).toEqual([{ ...loose(), job: "kitchen" }]);
    expect(openBalance(confirmed.ledger, owing())).toBe(0);
    expect(undone.ledger).toEqual(unsettled().ledger);
    expect(again.ledger).toEqual(confirmed.ledger);
  });

  it("refuses the undo whole, naming the change, while the allocation is withdrawn or the job was confirmed to another", () => {
    const confirmed = decidedIn(proposedIn(unsettled(), settling(), "settled"), on("settled", 1, "click-1", "confirm"));
    const withdrawn = { ...confirmed, ledger: accepted(withdraw(confirmed.ledger, "loose-to-wall")) };
    const alone = decidedIn(
      proposedIn(unsettled(), [{ kind: "assign-job", payment: "loose", job: "kitchen" }], "assigned"),
      on("assigned", 1, "click-1", "confirm"),
    );
    const moved = {
      ...alone,
      ledger: { ...alone.ledger, payments: [{ ...loose(), job: "bathroom" }] },
    };

    expect(decide(withdrawn, on("settled", 2, "click-2"))).toEqual(
      reverseRefused(1, { reason: "allocation-withdrawn", allocation: "loose-to-wall" }),
    );
    expect(decide(moved, on("assigned", 2, "click-2"))).toEqual(
      reverseRefused(0, { reason: "job-changed", payment: "loose", job: "bathroom" }),
    );
  });

  it("refuses to undo a job confirmed while an allocation made since rests on it, and the obligation recorded before it", () => {
    const assigned = decidedIn(
      proposedIn(unsettled(), [{ kind: "assign-job", payment: "loose", job: "kitchen" }], "assigned"),
      on("assigned", 1, "click-1", "confirm"),
    );
    const allocated = decidedIn(
      proposedIn(assigned, [settling()[1] as Change], "allocated"),
      on("allocated", 1, "click-2", "confirm"),
    );

    expect(decide(allocated, on("assigned", 2, "click-3"))).toEqual(
      reverseRefused(0, { reason: "payment-rested-on", payment: "loose", record: "allocation", id: "loose-to-wall" }),
    );
    expect(
      accepted(decide(decidedIn(allocated, on("allocated", 2, "click-3")), on("assigned", 2, "click-4"))).ledger,
    ).toEqual(unsettled().ledger);
  });
});
