import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { emptyBank } from "../../src/core/bank.ts";
import {
  type AttachmentRecord,
  type Conversations,
  emptyConversations,
  type Message,
  recordAttachment,
  recordConversationImport,
} from "../../src/core/conversation.ts";
import { type ItemProposalReport, type ItemProposalScope, proposeItems } from "../../src/core/item-proposals.ts";
import { type ReadingRecord, recordReading } from "../../src/core/kept-readings.ts";
import { emptyLedger, type Item } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import {
  type Action,
  type Books,
  type Command,
  decide,
  type Proposal,
  type ProposalState,
} from "../../src/core/proposals.ts";
import {
  checkedReading,
  type Draft,
  type Field,
  type Line,
  longestExcerpt,
  type Reading,
} from "../../src/core/reading.ts";
import { fridayMessages, fridayRange } from "../connectors/wacli-support.ts";
import { perTest } from "../per-test.ts";
import { chatReading, fetchedFile, hashOf, supplier, unavailableFile } from "./conversation-support.ts";
import {
  absent,
  failedFile,
  printed,
  readFile,
  receipt,
  someDraft,
  unreadable,
  unsupportedFile,
} from "./reading-support.ts";
import { accepted } from "./support.ts";

// The invented Friday in the kitchen group, kept by Saturday's import, the files of its attachments fetched, and what
// reading them gave: the gravel and sand receipts, a quote for the next stage and the proof of the PIX transfer. Every
// id, name, tax number, text, hash and amount is invented.

const [gravel, sand, , , voice, budget, proof] = fridayMessages as readonly [
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  ...Message[],
];

const imported = (conversations: Conversations, ...messages: readonly Message[]) =>
  accepted(recordConversationImport(conversations, chatReading(`import-${conversations.imports.length}`, messages)));
const fetched = (conversations: Conversations, ...records: readonly AttachmentRecord[]) =>
  records.reduce((each, record) => accepted(recordAttachment(each, record)), conversations);

/** The hash of the invented content of each message's file: the gravel receipt's photo is 1, the sand's 2, and so on. */
const contentOf = (message: Message) => hashOf(fridayMessages.indexOf(message) + 1);

const saturday = perTest(() => imported(emptyConversations, ...fridayMessages));

/** Saturday's import with the file of every attachment fetched, each of its own content. */
const allFetched = perTest(() =>
  fetched(saturday(), ...[gravel, sand, voice, budget, proof].map((each) => fetchedFile(each, contentOf(each)))),
);

const read = (value: Draft): Reading => accepted(checkedReading(value));
const kind = (value: "receipt" | "quote" | "payment-proof" | "other", excerpt = "Invented excerpt") =>
  ({ state: "read", value, excerpt }) as const;
const line = (description: string, amount: number): Line<number> => ({ description, amount, excerpt: description });

/** The invented gravel receipt, as reading its photo gave it. */
const gravelReading = perTest(() => read(receipt));
/** The invented sand receipt: two lines, no tax number, and a date that could not be read. */
const sandReading = perTest(() =>
  read({
    ...receipt,
    total: { state: "read", value: 32000, excerpt: "TOTAL R$ 320,00" },
    date: unreadable,
    receiver: { ...receipt.receiver, taxNumber: absent },
    items: [line("Areia média 1 m³", 16000), line("Areia média 1 m³", 16000)],
  }),
);
const quoteReading = perTest(() => read({ ...receipt, kind: kind("quote", "ORÇAMENTO") }));
const proofReading = perTest(() => read({ ...receipt, kind: kind("payment-proof", "Comprovante de PIX") }));

/** What reading each file gave, as kept against `conversations`. */
const kept = (conversations: Conversations, ...records: readonly ReadingRecord[]) =>
  records.reduce(
    (each, record) => accepted(recordReading(each, conversations, record)),
    [] as readonly ReadingRecord[],
  );

/** The Friday's readings: the two receipts, the quote and the proof. */
const fridayReadings = perTest(() =>
  kept(
    allFetched(),
    readFile(contentOf(gravel), gravelReading()),
    readFile(contentOf(sand), sandReading()),
    readFile(contentOf(budget), quoteReading()),
    readFile(contentOf(proof), proofReading()),
  ),
);

const books = (proposals: readonly Proposal[] = []): Books => ({
  ledger: emptyLedger,
  bank: emptyBank,
  people: [],
  proposals,
});

const friday: ItemProposalScope = { source: "wacli", ...fridayRange, job: "kitchen" };

/** The proposals for the Friday's range of the kitchen job, unless `request` says otherwise. */
const propose = (
  readings: readonly ReadingRecord[],
  conversations = allFetched(),
  request: Partial<ItemProposalScope> = {},
  start = books(),
) => proposeItems(start, conversations, readings, { ...friday, ...request });

/** The item a reading of the content `hash` gives, for the kitchen job, with `fields`. */
const itemOf = (hash: string, fields: Omit<Item, "id" | "job" | "evidence">): Item => ({
  id: `item:${hash}`,
  job: "kitchen",
  ...fields,
  evidence: [hash],
});

/** The item the gravel receipt gives. */
const gravelItem = () =>
  itemOf(contentOf(gravel), {
    amount: centavos(480_00),
    description: "Brita 2 m³",
    day: "2026-01-14",
    supplierName: "Depósito Exemplo Ltda",
    supplierTaxNumber: "00000000000000",
  });

/** The item the sand receipt gives. */
const sandItem = () =>
  itemOf(contentOf(sand), {
    amount: centavos(320_00),
    description: "Areia média 1 m³, Areia média 1 m³",
    day: undefined,
    supplierName: "Depósito Exemplo Ltda",
    supplierTaxNumber: undefined,
  });

/** The proposal to record `item`, as it is first suggested, under the identifier its evidence gives. */
const proposing = (item: Item): Proposal => ({
  id: `item-proposal:${item.evidence[0]}`,
  state: "suggested",
  version: 1,
  changes: [{ kind: "record-item", item }],
  decisions: [],
});

/** What proposing reports, with nothing done unless `fields` says otherwise. */
const report = (fields: Partial<ItemProposalReport>): ItemProposalReport => ({
  readings: 0,
  proposed: 0,
  alreadyProposed: 0,
  notProposed: {},
  ...fields,
});

/** The items the proposals would record, in their order. */
const itemsProposed = (proposals: readonly Proposal[]) =>
  proposals
    .flatMap((proposal) => proposal.changes)
    .flatMap((change) => (change.kind === "record-item" ? [change.item] : []));

/** The gravel receipt read into `draft` instead, and only it: what proposing it gives. */
function proposedFrom(draft: Draft) {
  const proposed = propose(kept(allFetched(), readFile(contentOf(gravel), read(draft))));
  return { ...proposed, items: itemsProposed(proposed.books.proposals) };
}

/** A decision that takes no changes of its own. */
type Verdict = Exclude<Action, "correct">;

/** The operator's decision to `action` the proposal, at the version it has. */
const decision = (proposal: Proposal, action: Verdict): Command => ({
  id: `${action}-${proposal.id}`,
  proposal: proposal.id,
  expectedVersion: proposal.version,
  author: "operator",
  at: "2026-01-12T18:00:00-03:00",
  action,
});

describe("accept-item-proposed-from-receipt: each receipt read in a range, with its total, is proposed as an item of the job asked for", () => {
  it("proposes the Friday's two receipts, oldest first, with the amount, day, supplier, description and evidence each reading gives", () => {
    const { books: after, report: counts } = propose(fridayReadings());

    expect(after.proposals).toEqual([proposing(gravelItem()), proposing(sandItem())]);
    expect(counts).toEqual(report({ readings: 4, proposed: 2, notProposed: { quote: 1, "payment-proof": 1 } }));
  });

  it("names the proposal and the item after the SHA-256 of the content read", () => {
    const [proposal] = propose(fridayReadings()).books.proposals;

    expect(proposal?.id).toBe(`item-proposal:${"0".repeat(63)}1`);
    expect(itemsProposed(propose(fridayReadings()).books.proposals)[0]?.id).toBe(`item:${"0".repeat(63)}1`);
  });

  it("proposes the item for the job asked for", () => {
    expect(itemsProposed(propose(fridayReadings(), allFetched(), { job: "bathroom" }).books.proposals)).toEqual([
      { ...gravelItem(), job: "bathroom" },
      { ...sandItem(), job: "bathroom" },
    ]);
  });

  it("changes neither the ledger, the bank nor the people, and keeps the proposals already there before the new ones", () => {
    const earlier: Proposal = { ...proposing({ ...gravelItem(), id: "earlier" }), id: "earlier" };
    const start = books([earlier]);
    const after = propose(fridayReadings(), allFetched(), {}, start).books;

    expect(after.ledger).toBe(start.ledger);
    expect(after.bank).toBe(start.bank);
    expect(after.people).toBe(start.people);
    expect(after.proposals).toEqual([earlier, proposing(gravelItem()), proposing(sandItem())]);
  });

  it("leaves the day unknown when the date was absent or unreadable, never taking the message's day", () => {
    for (const date of [absent, unreadable]) {
      expect(proposedFrom({ ...receipt, date }).items.map((each) => each.day)).toEqual([undefined]);
    }
    expect(proposedFrom(receipt).items.map((each) => each.day)).toEqual(["2026-01-14"]);
  });

  it("takes the supplier from the receiver, each of its name and tax number only when read, never from the payer", () => {
    const payer = receipt.receiver;
    const cases: readonly [Draft["receiver"], string | undefined, string | undefined][] = [
      [{ name: absent, taxNumber: absent }, undefined, undefined],
      [{ name: unreadable, taxNumber: unreadable }, undefined, undefined],
      [{ name: absent, taxNumber: receipt.receiver.taxNumber }, undefined, "00000000000000"],
      [{ name: receipt.receiver.name, taxNumber: unreadable }, "Depósito Exemplo Ltda", undefined],
    ];

    for (const [receiver, name, taxNumber] of cases) {
      const [item] = proposedFrom({ ...receipt, receiver, payer }).items;

      expect([item?.supplierName, item?.supplierTaxNumber]).toEqual([name, taxNumber]);
    }
  });

  it("describes the item by the descriptions of its lines, in order, joined by commas", () => {
    const lines = [line("Cimento CP II 50 kg", 3000), line("Areia fina", 2000), line("Brita 1", 1000)];

    expect(proposedFrom({ ...receipt, items: lines }).items.map((each) => each.description)).toEqual([
      "Cimento CP II 50 kg, Areia fina, Brita 1",
    ]);
  });

  it("describes an item whose receipt shows no line by the words that say what the document is", () => {
    const [item] = proposedFrom({ ...receipt, kind: kind("receipt", "CUPOM NÃO FISCAL"), items: [] }).items;

    expect(item?.description).toBe("CUPOM NÃO FISCAL");
  });

  it("keeps a description of 200 characters whole, and cuts a longer one to 199 and an ellipsis", () => {
    const described = (...lines: readonly string[]) =>
      proposedFrom({ ...receipt, items: lines.map((each) => line(each, 1)) }).items[0]?.description;

    expect(described("a".repeat(200))).toBe("a".repeat(200));
    expect(described("a".repeat(99), "b".repeat(99))).toBe(`${"a".repeat(99)}, ${"b".repeat(99)}`);
    expect(described("a".repeat(100), "b".repeat(99))).toBe(`${"a".repeat(100)}, ${"b".repeat(97)}…`);
    expect(described("a".repeat(150), "b".repeat(150), "c")).toBe(`${"a".repeat(150)}, ${"b".repeat(47)}…`);
  });

  /** The description of the gravel receipt read with no line, and `excerpt` as the words that say it is a receipt. */
  const describedBy = (excerpt: string) =>
    proposedFrom({ ...receipt, kind: kind("receipt", excerpt), items: [] }).items[0]?.description;

  it("cuts the words that say what the document is too, when the receipt shows no line", () => {
    expect(describedBy("c".repeat(longestExcerpt))).toBe(`${"c".repeat(199)}…`);
    expect(describedBy("c".repeat(201))).toBe(`${"c".repeat(199)}…`);
    expect(describedBy("c".repeat(200))).toBe("c".repeat(200));
  });

  it("never cuts a character in half: a pair split by the cut is left out whole, one before it is kept", () => {
    const tile = "\u{1F9F1}";

    expect(describedBy(`${"a".repeat(198)}${tile}${"b".repeat(10)}`)).toBe(`${"a".repeat(198)}…`);
    expect(describedBy(`${"a".repeat(197)}${tile}${"b".repeat(10)}`)).toBe(`${"a".repeat(197)}${tile}…`);
    expect(describedBy(`${tile}${"a".repeat(210)}`)).toBe(`${tile}${"a".repeat(197)}…`);
  });

  it("never leaves a cut description blank, even when the words kept are only spaces", () => {
    expect(describedBy(`${" ".repeat(250)}x`)).toBe(`${" ".repeat(199)}…`);
  });
});

describe("accept-item-proposed-from-receipt: the readings of a range are those of its fetched images and documents, each content once", () => {
  it("proposes nothing for a range with no reading, and counts none", () => {
    expect(propose([])).toEqual({ books: books(), report: report({}) });
  });

  it("takes a message at the very start of the range and none at its end", () => {
    const from = propose(fridayReadings(), allFetched(), { from: gravel.at, to: sand.at });
    const to = propose(fridayReadings(), allFetched(), { from: "2026-01-09T15:05:11Z", to: budget.at });

    expect(itemsProposed(from.books.proposals)).toEqual([gravelItem()]);
    expect(from.report).toEqual(report({ readings: 1, proposed: 1 }));
    expect(itemsProposed(to.books.proposals)).toEqual([sandItem()]);
  });

  it("proposes nothing for another conversation or another source", () => {
    const elsewhere = "elsewhere" as string as Message["source"];

    expect(propose(fridayReadings(), allFetched(), { conversation: supplier }).report).toEqual(report({}));
    expect(propose(fridayReadings(), allFetched(), { source: elsewhere }).report).toEqual(report({}));
  });

  it("leaves out a message marked missing, and takes it again once a read brings it back", () => {
    const monday = imported(allFetched(), ...fridayMessages.slice(1));
    const tuesday = imported(monday, ...fridayMessages);

    expect(itemsProposed(propose(fridayReadings(), monday).books.proposals)).toEqual([sandItem()]);
    expect(itemsProposed(propose(fridayReadings(), tuesday).books.proposals)).toEqual([gravelItem(), sandItem()]);
  });

  it("leaves out a file whose reading failed, was found unsupported or was not tried", () => {
    const readings = kept(
      allFetched(),
      failedFile(contentOf(gravel)),
      unsupportedFile(contentOf(sand)),
      readFile(contentOf(proof), gravelReading()),
    );

    expect(propose(readings)).toEqual({
      books: books([proposing({ ...gravelItem(), id: `item:${contentOf(proof)}`, evidence: [contentOf(proof)] })]),
      report: report({ readings: 1, proposed: 1 }),
    });
  });

  it("leaves out a reading whose message's attachment was not fetched, or is audio", () => {
    const sandUnavailable = fetched(saturday(), fetchedFile(gravel, contentOf(gravel)), unavailableFile(sand));
    const asAudio = fetched(saturday(), fetchedFile(voice, contentOf(gravel)));
    const readings = kept(
      allFetched(),
      readFile(contentOf(gravel), gravelReading()),
      readFile(contentOf(sand), sandReading()),
    );

    expect(itemsProposed(propose(readings, sandUnavailable).books.proposals)).toEqual([gravelItem()]);
    expect(propose(readings, asAudio).report).toEqual(report({}));
  });

  it("proposes a content that is the file of several messages once, where its oldest message is", () => {
    const same = fetched(
      saturday(),
      fetchedFile(proof, contentOf(sand)),
      fetchedFile(gravel, contentOf(gravel)),
      fetchedFile(sand, contentOf(sand)),
    );
    const readings = kept(same, readFile(contentOf(sand), sandReading()), readFile(contentOf(gravel), gravelReading()));

    expect(propose(readings, same)).toEqual({
      books: books([proposing(gravelItem()), proposing(sandItem())]),
      report: report({ readings: 2, proposed: 2 }),
    });
  });
});

/** A kind a reading may give, as the claim names the reason it is not proposed, and a total. */
const someKind = () =>
  fc.constantFrom<Field<"receipt" | "quote" | "payment-proof" | "other">>(
    kind("receipt"),
    kind("receipt"),
    kind("receipt"),
    kind("quote"),
    kind("payment-proof"),
    kind("other"),
    absent,
    unreadable,
  );
const someTotal = () =>
  fc.constantFrom<Field<number>>(
    { state: "read", value: 1, excerpt: "TOTAL R$ 0,01" },
    { state: "read", value: 123_45, excerpt: "TOTAL R$ 123,45" },
    absent,
    unreadable,
  );

/** What a kept file of the Friday may come to: no record, a reading of any kind and total, a failure or a document never sent. */
const someOutcome = () =>
  fc.oneof(
    fc.constant(undefined),
    fc
      .record({ draft: someDraft, kind: someKind(), total: someTotal() })
      .map(({ draft, ...fields }): Draft => ({ ...printed(draft), ...fields })),
    fc.constant("failed" as const),
    fc.constant("unsupported" as const),
  );

/** The Friday's files with `outcomes` recorded for them in turn: the gravel's, the sand's, the voice's, the budget's, the proof's. */
function readingsFrom(outcomes: readonly (Draft | "failed" | "unsupported" | undefined)[]): readonly ReadingRecord[] {
  const records = [gravel, sand, voice, budget, proof].flatMap((message, index): readonly ReadingRecord[] => {
    const outcome = outcomes[index];
    const hash = contentOf(message);
    if (outcome === undefined) {
      return [];
    }
    if (outcome === "failed") {
      return [failedFile(hash)];
    }
    return [outcome === "unsupported" ? unsupportedFile(hash) : readFile(hash, read(outcome))];
  });
  return kept(allFetched(), ...records);
}

/** Why the claim says a draft is not proposed, if it is not. */
function whyNot(draft: Draft): string | undefined {
  if (draft.kind.state !== "read") {
    return "kind-not-read";
  }
  if (draft.kind.value !== "receipt") {
    return draft.kind.value;
  }
  return draft.total.state === "read" ? undefined : "no-total";
}

describe("accept-item-proposal-only-receipts: only a receipt with its total read is proposed, and the others are counted by why", () => {
  it.each<[string, Partial<Draft>, keyof ItemProposalReport["notProposed"]]>([
    ["a quote, though it has a total", { kind: kind("quote") }, "quote"],
    ["a proof of payment, though it has a total", { kind: kind("payment-proof") }, "payment-proof"],
    ["another document, though it has a total", { kind: kind("other") }, "other"],
    ["a document whose kind is absent", { kind: absent }, "kind-not-read"],
    ["a document whose kind is unreadable", { kind: unreadable }, "kind-not-read"],
    ["a receipt whose total is absent", { total: absent }, "no-total"],
    ["a receipt whose total is unreadable", { total: unreadable }, "no-total"],
    ["a quote whose total is absent", { kind: kind("quote"), total: absent }, "quote"],
    ["a document of no kind read and no total", { kind: unreadable, total: absent }, "kind-not-read"],
  ])("does not propose %s, and counts it", (_what, fields, why) => {
    const { books: after, report: counts } = proposedFrom({ ...receipt, ...fields });

    expect(after).toEqual(books());
    expect(counts).toEqual(report({ readings: 1, notProposed: { [why]: 1 } }));
  });

  it("counts each reason as often as it comes", () => {
    const readings = kept(
      allFetched(),
      readFile(contentOf(gravel), quoteReading()),
      readFile(contentOf(sand), read({ ...receipt, kind: absent })),
      readFile(contentOf(budget), quoteReading()),
      readFile(contentOf(proof), read({ ...receipt, total: unreadable })),
    );

    expect(propose(readings).report).toEqual(
      report({ readings: 4, notProposed: { quote: 2, "kind-not-read": 1, "no-total": 1 } }),
    );
  });

  it("proposes exactly the receipts with a total among any readings, oldest first, and counts every reading once", () => {
    fc.assert(
      fc.property(fc.array(someOutcome(), { minLength: 5, maxLength: 5 }), (outcomes) => {
        const { books: after, report: counts } = propose(readingsFrom(outcomes));
        const held = [gravel, sand, budget, proof].flatMap((message) => {
          const outcome = outcomes[[gravel, sand, voice, budget, proof].indexOf(message)];
          return typeof outcome === "object" ? [{ hash: contentOf(message), draft: outcome }] : [];
        });
        const reasons = held.flatMap(({ draft }) => {
          const why = whyNot(draft);
          return why === undefined ? [] : [why];
        });

        expect(itemsProposed(after.proposals).map((each) => each.evidence)).toEqual(
          held.filter(({ draft }) => whyNot(draft) === undefined).map(({ hash }) => [hash]),
        );
        expect(counts.readings).toBe(held.length);
        expect(counts.proposed).toBe(held.length - reasons.length);
        expect(counts.alreadyProposed).toBe(0);
        expect(counts.notProposed).toEqual(
          Object.fromEntries([...new Set(reasons)].map((why) => [why, reasons.filter((each) => each === why).length])),
        );
      }),
    );
  });
});

describe("accept-item-proposed-once: the same content is proposed once, whatever the run, the conversation or the job", () => {
  const proposed = perTest(() => propose(fridayReadings()).books);
  const first = () => (proposed().proposals as [Proposal, ...Proposal[]])[0];

  it("proposes nothing when proposing again, gives back the same books, and counts what was proposed already", () => {
    const again = propose(fridayReadings(), allFetched(), {}, proposed());

    expect(again.books).toBe(proposed());
    expect(again.report).toEqual(
      report({ readings: 4, alreadyProposed: 2, notProposed: { quote: 1, "payment-proof": 1 } }),
    );
  });

  it.each<ProposalState>(["suggested", "pending", "confirmed", "corrected", "rejected"])(
    "leaves a proposal of the same content exactly as it is when it is %s, and adds none",
    (state) => {
      const decided = books([{ ...first(), state, version: 2 }]);
      const readings = kept(allFetched(), readFile(contentOf(gravel), gravelReading()));
      const again = propose(readings, allFetched(), {}, decided);

      expect(again.books).toBe(decided);
      expect(again.report).toEqual(report({ readings: 1, alreadyProposed: 1 }));
    },
  );

  it("does not propose again for another job a content already proposed, or confirmed, for one", () => {
    const confirmed = accepted(decide(proposed(), decision(first(), "confirm")));

    expect(propose(fridayReadings(), allFetched(), { job: "bathroom" }, proposed()).books).toBe(proposed());
    expect(propose(fridayReadings(), allFetched(), { job: "bathroom" }, confirmed).books).toBe(confirmed);
    expect(confirmed.ledger.items).toEqual([gravelItem()]);
  });

  it("does not propose again a content proposed from another conversation", () => {
    const fromSupplier: Message = { ...gravel, conversation: supplier, message: "3EB000000000000000C1" };
    const withSupplier = fetched(
      accepted(
        recordConversationImport(allFetched(), chatReading("supplier", [fromSupplier], { conversation: supplier })),
      ),
      fetchedFile(fromSupplier, contentOf(gravel)),
    );
    const readings = kept(withSupplier, readFile(contentOf(gravel), gravelReading()));
    const inSupplier = propose(readings, withSupplier, { conversation: supplier }, proposed());

    expect(inSupplier.books).toBe(proposed());
    expect(inSupplier.report).toEqual(report({ readings: 1, alreadyProposed: 1 }));
  });

  it("does not make again a proposal the operator rejected, and still proposes a receipt read since", () => {
    const sandOnly = kept(allFetched(), readFile(contentOf(sand), sandReading()));
    const rejected = accepted(decide(propose(sandOnly).books, decision(proposing(sandItem()), "reject")));
    const again = propose(fridayReadings(), allFetched(), {}, rejected);

    expect(again.books.proposals).toEqual([...rejected.proposals, proposing(gravelItem())]);
    expect(again.books.proposals[0]?.state).toBe("rejected");
    expect(again.report).toEqual(
      report({ readings: 4, proposed: 1, alreadyProposed: 1, notProposed: { quote: 1, "payment-proof": 1 } }),
    );
  });

  it("accept-undo-is-a-decision: does not make again a proposal whose decision was undone, which waits as it is", () => {
    const sandOnly = kept(allFetched(), readFile(contentOf(sand), sandReading()));
    const confirmed = accepted(decide(propose(sandOnly).books, decision(proposing(sandItem()), "confirm")));
    const undone = accepted(decide(confirmed, decision(confirmed.proposals[0] as Proposal, "undo")));
    const again = propose(sandOnly, allFetched(), {}, undone);

    expect(undone.proposals[0]).toMatchObject({ state: "suggested", version: 3 });
    expect(undone.ledger.items).toEqual([]);
    expect(again.books).toBe(undone);
    expect(again.report).toEqual(report({ readings: 1, alreadyProposed: 1 }));
  });

  it("adds nothing when proposing again after any decisions on what was proposed, for any job", () => {
    const actions = fc.constantFrom<Verdict>("confirm", "reject", "defer");

    fc.assert(
      fc.property(
        fc.array(someOutcome(), { minLength: 5, maxLength: 5 }),
        fc.array(actions, { maxLength: 5 }),
        fc.constantFrom("kitchen", "bathroom"),
        (outcomes, chosen, job) => {
          const readings = readingsFrom(outcomes);
          const once = propose(readings);
          const decided = once.books.proposals.reduce((current, proposal, index) => {
            const action = chosen[index];
            const outcome = action === undefined ? undefined : decide(current, decision(proposal, action));
            return outcome?.ok === true ? outcome.value : current;
          }, once.books);
          const again = propose(readings, allFetched(), { job }, decided);

          expect(again.books).toBe(decided);
          expect(again.report).toEqual({
            ...once.report,
            proposed: 0,
            alreadyProposed: once.report.proposed,
          });
        },
      ),
    );
  });
});

/** Text a reading may hold, of any characters, surrogate pairs among them: not blank, and up to `longest` long. */
const someText = (longest: number) =>
  fc
    .string({ unit: "grapheme", minLength: 1, maxLength: longest })
    .filter((value) => value.trim() !== "" && value.length <= longest);

/** A receipt with its total read, and any other field, its lines and its kind's excerpt in any characters. */
const someReceipt = () =>
  fc
    .record({
      draft: someDraft,
      excerpt: someText(longestExcerpt),
      lines: fc.array(
        fc.record({ description: someText(200), amount: fc.integer({ min: 1, max: 100_000 }), excerpt: someText(20) }),
        { maxLength: 12 },
      ),
      total: fc.integer({ min: 1, max: 100_000_000_000 }),
    })
    .map(
      ({ draft, excerpt, lines, total }): Draft => ({
        ...printed(draft),
        kind: kind("receipt", excerpt),
        total: { state: "read", value: total, excerpt: "TOTAL" },
        items: lines,
      }),
    );

describe("accept-item-proposal-confirms: a proposal made from a reading is one a person can confirm", () => {
  it("records nothing while the items are only proposed, and records each once the operator confirms it", () => {
    const proposed = propose(fridayReadings()).books;
    const confirmed = proposed.proposals.reduce(
      (current, proposal) => accepted(decide(current, decision(proposal, "confirm"))),
      proposed,
    );

    expect(proposed.ledger).toBe(emptyLedger);
    expect(confirmed.ledger).toEqual({ ...emptyLedger, items: [gravelItem(), sandItem()] });
    expect(confirmed.proposals.map((each) => each.state)).toEqual(["confirmed", "confirmed"]);
  });

  it("makes only proposals whose item the ledger accepts, from any receipt read with its total", () => {
    fc.assert(
      fc.property(fc.array(someReceipt(), { minLength: 1, maxLength: 5 }), (receipts) => {
        const { books: proposed, report: counts } = propose(readingsFrom(receipts));

        expect(counts.proposed).toBe(receipts.filter((_, index) => index !== 2).length);
        expect(proposed.proposals).toHaveLength(counts.proposed);
        const confirmed = proposed.proposals.reduce((current, proposal) => {
          const outcome = decide(current, decision(proposal, "confirm"));

          expect(outcome.ok).toBe(true);
          return outcome.ok ? outcome.value : current;
        }, proposed);
        expect(confirmed.ledger.items).toEqual(itemsProposed(proposed.proposals));
        for (const item of confirmed.ledger.items) {
          expect(item.description.length).toBeLessThanOrEqual(200);
          expect(item.description.trim()).not.toBe("");
          expect(item.description).toMatch(/^[^\uD800-\uDFFF]*$/u);
        }
      }),
    );
  });
});
