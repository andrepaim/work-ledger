import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Appearance } from "../../src/core/appearances.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { type Identifier, type Person, sameIdentifier } from "../../src/core/people.ts";
import type { Change, Command, Proposal, ProposalState } from "../../src/core/proposals.ts";
import { decisionOf, questionOf, waitingQuestions } from "../../src/core/review.ts";
import { waitingKindOf, waits } from "../../src/core/waiting.ts";
import { registrationId, renamingId } from "../../src/core/who-is-who.ts";
import { kitchen } from "../connectors/wacli-support.ts";
import { hashOf } from "./conversation-support.ts";
import { bought, owed, paid } from "./support.ts";

// Proposals as the store keeps them, made of invented changes, people and appearances. Every id, name, tax number,
// hash and amount is invented.

const name = (value: string): Identifier => ({ kind: "name", value });
const tax = (value: string): Identifier => ({ kind: "tax-number", value });
const chat = (value: string): Identifier => ({ kind: "chat-sender", source: "wacli", value });

const marina = name("marina lopes souza");
const marinaShort = name("marina l");
const marinaTax = tax("00000000011");
const sender = chat("5500000000009@s.whatsapp.net");
const other = name("outra pessoa");

/** Someone in the chat under `identifier`. */
const inChat = (identifier: Identifier): Appearance => ({
  in: "chat",
  identifiers: [identifier],
  names: ["Marina L."],
  messages: 12,
  first: "2026-01-05T12:00:00Z",
  last: "2026-01-09T12:00:00Z",
  conversations: [kitchen],
});

/** A counterparty of the bank under `identifier`. */
const inBank = (identifier: Identifier): Appearance => ({
  in: "bank",
  identifiers: [identifier],
  names: ["MARINA L SOUZA"],
  movements: 3,
  cameIn: centavos(5_800_00),
  wentOut: centavos(0),
  first: "2026-01-05T12:00:00.000Z",
  last: "2026-01-09T12:00:00.000Z",
});

/** A party of the documents under `identifiers`. */
const inDocuments = (...identifiers: readonly [Identifier, ...Identifier[]]): Appearance => ({
  in: "documents",
  identifiers,
  names: ["Marina Lopes Souza"],
  taxNumber: undefined,
  asReceiver: 1,
  asPayer: 1,
  files: [hashOf(1)],
});

const recordedMarina: Person = { id: "marina", name: "Marina L.", identifiers: [marinaShort] };

/** A proposal under `id` in `state` holding `changes`, decided by `decisions`. */
function proposalOf(
  id: string,
  changes: readonly Change[],
  state: ProposalState = "suggested",
  decisions: readonly Command[] = [],
): Proposal {
  return { id, state, version: 1 + decisions.length, changes, decisions };
}

/** A decision on the proposal `id`, taken at `at`. */
const decision = (id: string, action: "confirm" | "reject" | "defer" | "undo", at: string): Command => ({
  id: `${action}-${at}`,
  proposal: id,
  expectedVersion: 1,
  author: "owner",
  at,
  action,
});

const gravel = hashOf(0xa1);
const itemOf = (evidence: readonly string[]) => bought(`item:${gravel}`, 480, { evidence });

describe("accept-review-item: an item's proposal asks to record the item read from its file", () => {
  it("asks to record the item of its one change, the file being the content its id names and the item's evidence holds", () => {
    const item = itemOf([hashOf(0xb2), gravel]);

    expect(questionOf(proposalOf(`item-proposal:${gravel}`, [{ kind: "record-item", item }]), [], [])).toEqual({
      kind: "items",
      as: "item",
      item,
      file: gravel,
    });
  });

  it("asks for its changes when the item's evidence does not hold the content its id names", () => {
    const changes: readonly Change[] = [{ kind: "record-item", item: itemOf([gravel]) }];

    expect(questionOf(proposalOf(`item-proposal:${hashOf(0xb2)}`, changes), [], [])).toEqual({
      kind: "items",
      as: "changes",
      changes,
    });
    expect(questionOf(proposalOf("another-id", changes), [], [])).toEqual({ kind: "items", as: "changes", changes });
  });

  it("asks for its changes when the item comes with another change", () => {
    const changes: readonly Change[] = [
      { kind: "record-item", item: itemOf([gravel]) },
      { kind: "record-obligation", obligation: owed("back", 480) },
    ];

    expect(questionOf(proposalOf(`item-proposal:${gravel}`, changes), [], [])).toEqual({
      kind: "items",
      as: "changes",
      changes,
    });
  });
});

describe("accept-review-who-is-who: who is who asks about a new person or someone's identifiers, with the appearances that carry them", () => {
  const appearances = [inChat(sender), inBank(marinaShort), inDocuments(marinaTax, marina), inBank(other)];

  it("asks whether a new person's identifiers are one person's, with the appearances that carry any of them", () => {
    const person: Person = { id: "person:new", name: "Marina L.", identifiers: [marinaShort, marina] };

    expect(questionOf(proposalOf("p", [{ kind: "record-person", person }]), [], appearances)).toEqual({
      kind: "people",
      as: "new-person",
      registered: false,
      mine: false,
      person,
      identifiers: [marinaShort, marina],
      appearances: [inBank(marinaShort), inDocuments(marinaTax, marina)],
    });
  });

  it("says of a new person whether the owner registered them by hand, by the proposal's id alone", () => {
    const person: Person = { id: "person:new", name: "Marina L.", identifiers: [marinaShort] };
    const asked = (id: string) => questionOf(proposalOf(id, [{ kind: "record-person", person }]), [], appearances);

    expect([asked(registrationId("pedido-1")), asked("who-is-who:x")]).toEqual([
      expect.objectContaining({ as: "new-person", registered: true }),
      expect.objectContaining({ as: "new-person", registered: false }),
    ]);
  });

  it("accept-rename-shown: asks of a rename by hand whether to rename the person from the name it replaces to its own, by the proposal's id alone", () => {
    const rename: Change = { kind: "rename-person", person: "marina", replaces: "MARINA L", name: "Marina Lopes" };

    expect(questionOf(proposalOf(renamingId("pedido-1"), [rename]), [], appearances)).toEqual({
      kind: "people",
      as: "rename",
      replaces: "MARINA L",
      name: "Marina Lopes",
    });
    for (const [id, changes] of [
      ["who-is-who:x", [rename]],
      [renamingId("pedido-2"), [rename, rename]],
      [renamingId("pedido-3"), [{ kind: "remove-identifier", person: "marina", identifier: marinaShort }]],
    ] as const) {
      expect(questionOf(proposalOf(id, changes), [recordedMarina], appearances)).toMatchObject({ as: "changes" });
    }
  });

  it("asks whether every identifier the changes give is the same person's, recorded, with the appearances that carry any", () => {
    const changes: readonly Change[] = [
      { kind: "add-identifier", person: "marina", identifier: marinaTax },
      { kind: "add-identifier", person: "marina", identifier: sender },
    ];

    expect(questionOf(proposalOf("p", changes), [recordedMarina], appearances)).toEqual({
      kind: "people",
      as: "identifiers",
      person: "marina",
      recorded: recordedMarina,
      identifiers: [marinaTax, sender],
      appearances: [inChat(sender), inDocuments(marinaTax, marina)],
    });
  });

  it("asks about the identifier of someone no longer recorded, by their id, and with no appearance that carries it", () => {
    const changes: readonly Change[] = [{ kind: "add-identifier", person: "gone", identifier: name("ninguem aqui") }];

    expect(questionOf(proposalOf("p", changes), [recordedMarina], appearances)).toEqual({
      kind: "people",
      as: "identifiers",
      person: "gone",
      recorded: undefined,
      identifiers: [name("ninguem aqui")],
      appearances: [],
    });
  });

  it.each<[string, readonly Change[]]>([
    [
      "identifiers for two people",
      [
        { kind: "add-identifier", person: "marina", identifier: marinaTax },
        { kind: "add-identifier", person: "other", identifier: sender },
      ],
    ],
    [
      "an identifier and a new name",
      [
        { kind: "add-identifier", person: "marina", identifier: marinaTax },
        { kind: "rename-person", person: "marina", replaces: "Marina L.", name: "Marina" },
      ],
    ],
    ["a new name", [{ kind: "rename-person", person: "marina", replaces: "Marina L.", name: "Marina" }]],
    ["an identifier taken away", [{ kind: "remove-identifier", person: "marina", identifier: marinaShort }]],
    [
      "a new person and an identifier",
      [
        { kind: "record-person", person: recordedMarina },
        { kind: "add-identifier", person: "marina", identifier: marinaTax },
      ],
    ],
  ])("asks for the changes of a proposal of who is who holding %s", (_what, changes) => {
    expect(questionOf(proposalOf("p", changes), [recordedMarina], appearances)).toEqual({
      kind: "people",
      as: "changes",
      changes,
    });
  });

  it("gives, for any identifiers and appearances, exactly the appearances that carry an identifier proposed, in order", () => {
    const pool = [marina, marinaShort, marinaTax, sender, other, chat("5500000000008@s.whatsapp.net")];
    const someIdentifiers = fc.uniqueArray(fc.constantFrom(...pool), { minLength: 1, maxLength: 4 });
    const someAppearance = fc.oneof(
      fc.constantFrom(...pool).map(inChat),
      fc.constantFrom(...pool).map(inBank),
      someIdentifiers.map(([first, ...rest]) => inDocuments(first ?? marina, ...rest)),
    );
    const someProposal = fc.oneof(
      someIdentifiers.map((identifiers) =>
        proposalOf("p", [{ kind: "record-person", person: { id: "new", name: "Nova", identifiers } }]),
      ),
      someIdentifiers.map((identifiers) =>
        proposalOf(
          "p",
          identifiers.map((identifier) => ({ kind: "add-identifier", person: "marina", identifier })),
        ),
      ),
    );

    fc.assert(
      fc.property(someProposal, fc.array(someAppearance, { maxLength: 8 }), (proposal, all) => {
        const question = questionOf(proposal, [recordedMarina], all);
        const asked = question.as === "new-person" || question.as === "identifiers" ? question : undefined;
        const proposed = asked?.identifiers ?? [];
        const carries = (appearance: Appearance) =>
          appearance.identifiers.some((each) => proposed.some((identifier) => sameIdentifier(each, identifier)));

        expect(question.kind).toBe("people");
        expect(asked?.appearances).toEqual(all.filter(carries));
      }),
    );
  });
});

describe("accept-review-other: a re-link and any other proposal ask for their changes, in order", () => {
  const relink: Change = {
    kind: "relink-bank-evidence",
    evidence: { id: "evidence", payment: "transfer", source: "saldo", transaction: "t-2" },
    replaces: "earlier",
  };

  it("asks for the changes of a payment to re-link and of another proposal, of a proposal with none too", () => {
    const others: readonly Change[] = [
      { kind: "record-payment", payment: paid("transfer", 800) },
      { kind: "assign-job", payment: "transfer", job: "cozinha" },
    ];

    expect(questionOf(proposalOf("r", [relink]), [], [])).toEqual({
      kind: "relinks",
      as: "changes",
      changes: [relink],
    });
    expect(questionOf(proposalOf("o", others), [], [])).toEqual({ kind: "others", as: "changes", changes: others });
    expect(questionOf(proposalOf("none", []), [], [])).toEqual({ kind: "others", as: "changes", changes: [] });
  });

  it("asks, for any proposal, a question of the kind the proposal is counted as", () => {
    const pool: readonly Change[] = [
      relink,
      { kind: "record-item", item: itemOf([gravel]) },
      { kind: "record-payment", payment: paid("transfer", 800) },
      { kind: "withdraw", allocation: "a" },
      { kind: "record-person", person: recordedMarina },
      { kind: "add-identifier", person: "marina", identifier: marinaTax },
      { kind: "rename-person", person: "marina", replaces: "Marina L.", name: "Marina" },
      { kind: "record-obligation", obligation: owed("stage", 500) },
    ];
    const someProposal = fc
      .record({
        changes: fc.array(fc.constantFrom(...pool), { maxLength: 4 }),
        id: fc.constantFrom("p", gravel, "agreed:p"),
      })
      .map(({ changes, id }) => proposalOf(id === gravel ? `item-proposal:${gravel}` : id, changes));

    fc.assert(
      fc.property(someProposal, (proposal) => {
        const question = questionOf(proposal, [recordedMarina], [inBank(marinaShort)]);

        expect(question.kind).toBe(waitingKindOf(proposal));
        if (question.as === "changes") {
          expect(question.changes).toBe(proposal.changes);
        }
      }),
    );
  });
});

describe("accept-agreements-shown: an agreement by hand asks to record its obligation, with the person it is with", () => {
  const owing = owed("o", 500, { debtor: "marina", creditor: ownSide });
  const owingTo = owed("o", 500, { debtor: ownSide, creditor: "marina" });

  it("asks, of the kind of any other, to record its obligation, with the person as recorded now, of either side", () => {
    for (const obligation of [owing, owingTo]) {
      expect(
        questionOf(proposalOf("agreed:p", [{ kind: "record-obligation", obligation }]), [recordedMarina], []),
      ).toEqual({ kind: "others", as: "agreement", obligation, person: recordedMarina });
    }
  });

  it("asks with no person once they are no longer recorded, and for its changes when it is no agreement by hand", () => {
    const changes: readonly Change[] = [{ kind: "record-obligation", obligation: owing }];

    expect(questionOf(proposalOf("agreed:p", changes), [], [])).toEqual({
      kind: "others",
      as: "agreement",
      obligation: owing,
      person: undefined,
    });
    expect(questionOf(proposalOf("p", changes), [recordedMarina], [])).toEqual({
      kind: "others",
      as: "changes",
      changes,
    });
  });
});

describe("accept-review-queue: every proposal that waits asks one question, in the order kept", () => {
  it("gives each proposal that waits, suggested or left pending, with what it asks, and none decided", () => {
    const changes: readonly Change[] = [{ kind: "assign-job", payment: "transfer", job: "cozinha" }];
    const proposals = [
      proposalOf("a", changes, "pending"),
      proposalOf("b", changes, "confirmed"),
      proposalOf("c", changes),
      proposalOf("d", changes, "rejected"),
      proposalOf("e", changes, "corrected"),
    ];

    expect(waitingQuestions(proposals, [], [])).toEqual([
      { proposal: proposals[0], question: { kind: "others", as: "changes", changes } },
      { proposal: proposals[2], question: { kind: "others", as: "changes", changes } },
    ]);
  });

  it("gives, for any proposals, exactly those that wait, once each and in order, each with its own question", () => {
    const someProposals = fc.array(
      fc.record({
        state: fc.constantFrom<ProposalState>("suggested", "pending", "confirmed", "corrected", "rejected"),
        person: fc.boolean(),
      }),
      { maxLength: 10 },
    );

    fc.assert(
      fc.property(someProposals, (drawn) => {
        const proposals = drawn.map(({ state, person }, index) =>
          proposalOf(
            `p${index}`,
            person
              ? [{ kind: "add-identifier", person: "marina", identifier: marinaTax }]
              : [{ kind: "withdraw", allocation: "a" }],
            state,
          ),
        );
        const waiting = waitingQuestions(proposals, [recordedMarina], [inDocuments(marinaTax)]);

        expect(waiting.map(({ proposal }) => proposal)).toEqual(proposals.filter(waits));
        for (const { proposal, question } of waiting) {
          expect(question).toEqual(questionOf(proposal, [recordedMarina], [inDocuments(marinaTax)]));
        }
      }),
    );
  });
});

describe("accept-review-decided-and-unknown: a decided proposal says how and when it was decided", () => {
  const changes: readonly Change[] = [{ kind: "withdraw", allocation: "a" }];

  it("says nothing of a proposal that waits, suggested or left pending", () => {
    expect(decisionOf(proposalOf("p", changes))).toBeUndefined();
    expect(decisionOf(proposalOf("p", changes, "pending", [decision("p", "defer", "2026-12-09T10:00:00.000Z")]))).toBe(
      undefined,
    );
  });

  it("accept-undo-is-a-decision: says nothing of a proposal whose last decision was undone, which waits and is asked again", () => {
    const undone = proposalOf("p", changes, "suggested", [
      decision("p", "confirm", "2026-12-09T10:00:00.000Z"),
      decision("p", "undo", "2026-12-09T10:05:00.000Z"),
    ]);

    expect(decisionOf(undone)).toBeUndefined();
    expect(waitingQuestions([undone], [], [])).toEqual([{ proposal: undone, question: questionOf(undone, [], []) }]);
  });

  it("says how a decided proposal was decided, and the instant of its last decision", () => {
    const deferred = decision("p", "defer", "2026-12-09T10:00:00.000Z");
    const confirmed = decision("p", "confirm", "2026-12-10T17:05:00.000Z");

    expect(decisionOf(proposalOf("p", changes, "confirmed", [deferred, confirmed]))).toEqual({
      state: "confirmed",
      at: "2026-12-10T17:05:00.000Z",
    });
    expect(decisionOf(proposalOf("p", changes, "rejected", [decision("p", "reject", "2026-12-10T10:00:00Z")]))).toEqual(
      { state: "rejected", at: "2026-12-10T10:00:00Z" },
    );
    expect(decisionOf(proposalOf("p", changes, "corrected"))).toEqual({ state: "corrected", at: undefined });
  });
});

describe("accept-settled-shown: a payment said of an agreement asks, of the kind of a payment, its allocation and the job it confirms", () => {
  const put = { id: "settlement:p", payment: "pix", obligation: "agreement:a", amount: centavos(350_00) };
  const assign: Change = { kind: "assign-job", payment: "pix", job: "cozinha" };

  it("asks, as a payment, with the allocation it makes and the job it confirms first, or none", () => {
    expect(questionOf(proposalOf("settled:p", [assign, { kind: "allocate", allocation: put }]), [], [])).toEqual({
      kind: "payments",
      as: "settlement",
      allocation: put,
      job: "cozinha",
    });
    expect(questionOf(proposalOf("settled:p", [{ kind: "allocate", allocation: put }]), [], [])).toEqual({
      kind: "payments",
      as: "settlement",
      allocation: put,
      job: undefined,
    });
    expect(waitingKindOf(proposalOf("settled:p", [{ kind: "allocate", allocation: put }]))).toBe("payments");
  });

  it("asks for its changes, of the kind of any other, when its id is no settlement's", () => {
    const changes: readonly Change[] = [assign, { kind: "allocate", allocation: put }];

    expect(questionOf(proposalOf("p", changes), [], [])).toEqual({ kind: "others", as: "changes", changes });
    expect(waitingKindOf(proposalOf("p", changes))).toBe("others");
  });
});
