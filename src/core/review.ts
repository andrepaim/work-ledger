import { agreedParty, agreementAsked, type SettlementAsked, settlementAsked } from "./agreements.ts";
import type { Appearance } from "./appearances.ts";
import { cashAsked } from "./cash.ts";
import { otherSideOf, type PaymentAsked, paymentAsked } from "./document-payments.ts";
import { correctedItem } from "./item-corrections.ts";
import { itemProposalId } from "./item-proposals.ts";
import type { Allocation, Item, Obligation, Payment } from "./ledger.ts";
import { type ToldAsked, toldAsked } from "./notices.ts";
import { type Identifier, type People, type Person, sameIdentifier } from "./people.ts";
import type { Change, Proposal } from "./proposals.ts";
import { type ReimbursementAsked, reimbursementAsked } from "./reimbursements.ts";
import { settledAmountAsked } from "./settled-amounts.ts";
import { type WaitingKind, waitingKindOf, waits } from "./waiting.ts";
import { givesOwn, isMine, isRegistration, isRenaming } from "./who-is-who.ts";

// What a proposal asks the owner, worked out from the records it needs, for the queue A conferir to say it in words.

/**
 * What a proposal asks, by the kind of decision it is (`waitingKindOf`):
 *
 * - an item from a receipt: the proposal's one change records an item, and the file is the content its id names, which
 *   the item's evidence holds too; the item is the one the proposal's last decision recorded in its place when that
 *   decision corrected it (`correctedItem`), else the proposal's;
 * - the business's own, for who is who: the proposal's id says the owner said an entry is the business's own
 *   (`mineId`), and its changes give the business's own record a name and identifiers (`givesOwn`): the identifiers in
 *   the order of the changes, and the name it records, else the first name of the appearances, else none;
 * - a new person, for who is who: the proposal's one change records a person, whose identifiers are the ones proposed,
 *   and whether its last decision said, in its place, that they are the business's own (`thisIsMe`, `givesOwn`);
 * - identifiers for someone: every change gives one identifier to the same person, recorded or not any more, the
 *   identifiers in the order of the changes;
 * - a rename by hand, for who is who: the proposal's id is a rename's (`renamingId`) and its one change renames a
 *   person, from the name it replaces to its own;
 * - a payment of a document: the proposal is one (`paymentAsked`), with what it pays and the other side, the person
 *   recorded under the other side's id, as recorded now, else the person it records, or none when there is neither, and
 *   whether the owner's first answer to it was that the movement did not pay the document;
 * - a payment said of an agreement (`settlementAsked`), of the kind of a payment: the allocation it makes and the job it
 *   confirms first, if it does, whose payment and obligation the ledger is asked for when it is said in words;
 * - an agreement by hand (`agreementAsked`), of the kind of any other: the obligation it records, and the person it is
 *   with, as recorded now, or none when they are no longer recorded;
 * - a reimbursement asked in the chat (`reimbursementAsked`), of the kind of what is asked in the chat: what it
 *   records, the other side, the person recorded under their id, as recorded now, else the person it records, or none
 *   when there is neither, and whether the owner's first answer to it was that it is no reimbursement;
 * - a payment told in the chat (`toldAsked`), of the kind of what is asked in the chat: what it records, and whether
 *   the owner's first answer to it was that it is not what the payment covered;
 * - an amount agreed in the chat (`settledAmountAsked`), of the kind of what is asked in the chat: the obligation it
 *   records, the person it is with, as recorded now, or none when they are no longer recorded, and whether the owner's
 *   first answer to it was that it is no agreement;
 * - and for every other proposal, of whatever kind, its changes, in order.
 *
 * The appearances of who is who are those, in the order of the list given, that carry any identifier proposed.
 */
export type Question =
  | { readonly kind: "items"; readonly as: "item"; readonly item: Item; readonly file: string }
  | {
      readonly kind: "people";
      readonly as: "new-person";
      /** Whether the owner registered this person by hand, the proposal being a registration (`registrationId`). */
      readonly registered: boolean;
      /** Whether the last decision gave the identifiers to the business's own record in place of the person. */
      readonly mine: boolean;
      readonly person: Person;
      readonly identifiers: readonly Identifier[];
      readonly appearances: readonly Appearance[];
    }
  | {
      readonly kind: "people";
      readonly as: "identifiers";
      readonly person: string;
      readonly recorded: Person | undefined;
      readonly identifiers: readonly [Identifier, ...Identifier[]];
      readonly appearances: readonly Appearance[];
    }
  | {
      readonly kind: "people";
      readonly as: "mine";
      readonly name: string | undefined;
      readonly identifiers: readonly Identifier[];
      readonly appearances: readonly Appearance[];
    }
  | { readonly kind: "people"; readonly as: "rename"; readonly replaces: string; readonly name: string }
  | ({
      readonly kind: "payments";
      readonly as: "payment";
      readonly other: Person | undefined;
      /** Whether the owner first said the movement did not pay the document (`declinePayment`). */
      readonly declined: boolean;
    } & PaymentAsked)
  | {
      readonly kind: "payments";
      readonly as: "cash";
      readonly payment: Payment;
      readonly person: Person | undefined;
      readonly allocation: Allocation | undefined;
    }
  | ({ readonly kind: "payments"; readonly as: "settlement" } & SettlementAsked)
  | ({
      readonly kind: "asks";
      readonly as: "reimbursement";
      readonly other: Person | undefined;
      /** Whether the owner first said it is no reimbursement (`declineReimbursement`). */
      readonly declined: boolean;
    } & ReimbursementAsked)
  | ({
      readonly kind: "asks";
      readonly as: "told";
      /** Whether the owner first said it is not what the payment covered (`declineTold`). */
      readonly declined: boolean;
    } & ToldAsked)
  | {
      readonly kind: "asks";
      readonly as: "settled-amount";
      readonly obligation: Obligation;
      readonly person: Person | undefined;
      /** Whether the owner first said it is no agreement (`declineAgreementTold`). */
      readonly declined: boolean;
    }
  | {
      readonly kind: "others";
      readonly as: "agreement";
      readonly obligation: Obligation;
      readonly person: Person | undefined;
    }
  | { readonly kind: WaitingKind; readonly as: "changes"; readonly changes: readonly Change[] };

/** A proposal that waits, with what it asks. */
export type Waiting = { readonly proposal: Proposal; readonly question: Question };

/** How a proposal was decided: its state, and the instant of its last decision, when it holds one. */
export type Decision = { readonly state: "confirmed" | "corrected" | "rejected"; readonly at: string | undefined };

/**
 * What `proposal` asks, given the people recorded and `appearances`, the list `appearancesOf` gives. It decides
 * nothing, and is the same whether the proposal waits or was decided, but for the item a correction recorded.
 */
export function questionOf(proposal: Proposal, people: People, appearances: readonly Appearance[]): Question {
  const { changes } = proposal;
  const [first, ...rest] = changes;
  const carrying = (identifiers: readonly Identifier[]) =>
    appearances.filter((appearance) =>
      appearance.identifiers.some((each) => identifiers.some((proposed) => sameIdentifier(each, proposed))),
    );
  if (first?.kind === "record-item" && rest.length === 0) {
    const file = first.item.evidence.find((hash) => itemProposalId(hash) === proposal.id);
    if (file !== undefined) {
      return { kind: "items", as: "item", item: correctedItem(proposal) ?? first.item, file };
    }
  }
  const mine = mineQuestion(proposal, carrying);
  if (mine !== undefined) {
    return mine;
  }
  if (first?.kind === "record-person" && rest.length === 0) {
    const { person } = first;
    const last = proposal.decisions.at(-1);
    return {
      kind: "people",
      as: "new-person",
      registered: isRegistration(proposal.id),
      mine: last?.action === "correct" && givesOwn(last.changes),
      person,
      identifiers: person.identifiers,
      appearances: carrying(person.identifiers),
    };
  }
  if (first?.kind === "rename-person" && rest.length === 0 && isRenaming(proposal.id)) {
    return { kind: "people", as: "rename", replaces: first.replaces, name: first.name };
  }
  if (first?.kind === "add-identifier") {
    const given = rest.flatMap((change) =>
      change.kind === "add-identifier" && change.person === first.person ? [change.identifier] : [],
    );
    if (given.length === rest.length) {
      const identifiers = [first.identifier, ...given] as const;
      return {
        kind: "people",
        as: "identifiers",
        person: first.person,
        recorded: people.find((each) => each.id === first.person),
        identifiers,
        appearances: carrying(identifiers),
      };
    }
  }
  return moneyQuestion(proposal, people) ?? { kind: waitingKindOf(proposal), as: "changes", changes };
}

/**
 * What `proposal` asks when the owner said by hand that records are the business's own, as `questionOf` tells it, the
 * appearances that carry its identifiers being those `carrying` gives; nothing for any other proposal.
 */
function mineQuestion(
  proposal: Proposal,
  carrying: (identifiers: readonly Identifier[]) => readonly Appearance[],
): Question | undefined {
  const { id, changes } = proposal;
  if (!(isMine(id) && givesOwn(changes))) {
    return undefined;
  }
  const identifiers = changes.flatMap((change) =>
    change.kind === "record-person" ? change.person.identifiers : [change.identifier],
  );
  const appearing = carrying(identifiers);
  const recorded = changes.flatMap((change) => (change.kind === "record-person" ? [change.person.name] : []));
  return {
    kind: "people",
    as: "mine",
    name: recorded[0] ?? appearing.flatMap(({ names }) => names)[0],
    identifiers,
    appearances: appearing,
  };
}

/**
 * What `proposal` asks when it is about money the owner said by hand: a payment of a document, a payment said of an
 * agreement, a reimbursement asked in the chat, a payment told in the chat, an amount agreed in the chat or an
 * agreement, as `questionOf` tells them;
 * nothing for any other proposal.
 */
function moneyQuestion(proposal: Proposal, people: People): Question | undefined {
  const paid = paymentAsked(proposal);
  if (paid !== undefined) {
    const party = otherSideOf(paid.payment);
    return {
      kind: "payments",
      as: "payment",
      ...paid,
      other: people.find(({ id }) => id === party) ?? paid.registers,
      declined: proposal.decisions[0]?.action === "reject",
    };
  }
  const cash = cashAsked(proposal);
  if (cash !== undefined) {
    const party = otherSideOf(cash);
    const linked = proposal.changes[1];
    return {
      kind: "payments",
      as: "cash",
      payment: cash,
      person: people.find(({ id }) => id === party),
      allocation: linked?.kind === "allocate" ? linked.allocation : undefined,
    };
  }
  const settling = settlementAsked(proposal);
  if (settling !== undefined) {
    return { kind: "payments", as: "settlement", ...settling };
  }
  const reimbursing = reimbursementAsked(proposal);
  if (reimbursing !== undefined) {
    const party = agreedParty(reimbursing.obligation);
    return {
      kind: "asks",
      as: "reimbursement",
      ...reimbursing,
      other: people.find(({ id }) => id === party) ?? reimbursing.registers,
      declined: proposal.decisions[0]?.action === "reject",
    };
  }
  const declined = proposal.decisions[0]?.action === "reject";
  const told = toldAsked(proposal);
  if (told !== undefined) {
    return { kind: "asks", as: "told", ...told, declined };
  }
  const settled = settledAmountAsked(proposal);
  if (settled !== undefined) {
    const party = agreedParty(settled);
    const person = people.find(({ id }) => id === party);
    return { kind: "asks", as: "settled-amount", obligation: settled, person, declined };
  }
  const obligation = agreementAsked(proposal);
  if (obligation === undefined) {
    return undefined;
  }
  const party = agreedParty(obligation);
  return { kind: "others", as: "agreement", obligation, person: people.find(({ id }) => id === party) };
}

/** The proposals of `proposals` that wait for a decision, in the order they are kept, each with what it asks. */
export function waitingQuestions(
  proposals: readonly Proposal[],
  people: People,
  appearances: readonly Appearance[],
): readonly Waiting[] {
  return proposals.filter(waits).map((proposal) => ({ proposal, question: questionOf(proposal, people, appearances) }));
}

/** How `proposal` was decided; nothing while it waits, suggested or left pending. */
export function decisionOf(proposal: Proposal): Decision | undefined {
  const { state, decisions } = proposal;
  return state === "suggested" || state === "pending" ? undefined : { state, at: decisions.at(-1)?.at };
}
