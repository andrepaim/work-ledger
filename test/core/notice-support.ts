import type { Ask, Part } from "../../src/core/asks.ts";
import type { Movement } from "../../src/core/bank.ts";
import type { Message } from "../../src/core/conversation.ts";
import type { BankEvidence, Obligation, Payment } from "../../src/core/ledger.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Person } from "../../src/core/people.ts";
import { checkedReading } from "../../src/core/reading.ts";
import type { AskedBooks } from "../../src/core/reimbursement-asks.ts";
import { bankOf, invented } from "../web/money-support.ts";
import { fetchedFile, hashOf } from "./conversation-support.ts";
import { readFile, receipt } from "./reading-support.ts";
import {
  booksOf,
  cementItem,
  contractor,
  gravelItem,
  messages,
  ownerId,
  photo,
  readOn,
  said,
  sandItem,
} from "./reimbursement-support.ts";
import { accepted, ledgerOf, owed, paid } from "./support.ts";

// The contractor of `reimbursement-support.ts` paid back by the business with one transfer, on 25 October 2026, which
// the owner says in the chat covered the gravel, the sand, the cement and the freight, with the proof of the transfer
// attached. Every name, number, id, text, amount and hash here is invented.

/** The proof of the transfer, as a file's content. */
export const proofFile = hashOf(0xc4);

/** The owner, as the sender of a message. */
export const owner = { fromOwner: true, sender: ownerId, senderName: undefined } as const;

/** The cement's photo of the 20th, and the messages of the 25th: the proof, the notice and the contractor's thanks. */
export const noticeMessages = () => ({
  cement: photo("m-6", "2026-10-20T15:00:00Z", "Nota do cimento"),
  proof: photo("m-7", "2026-10-25T14:00:00Z", "Comprovante", owner),
  notice: said(
    "m-8",
    "2026-10-25T14:01:00Z",
    "Te mandei 400,00 hoje: brita 176,79, areia 95,00, cimento 64,50 e frete 30,00",
    owner,
  ),
  thanks: said("m-9", "2026-10-25T14:30:00Z", "Recebi, obrigada"),
});

/** A part of the notice, of `amount` centavos, written as `excerpt` in its second message. */
export const part = (amount: number, excerpt: string): Part => ({ amount: centavos(amount), message: 2, excerpt });

/** The parts the owner lists: the gravel's, the sand's, the cement's and the freight's, which nothing is owed for. */
export const parts = (): readonly [Part, Part, Part, Part] => [
  part(176_79, "brita 176,79"),
  part(95_00, "areia 95,00"),
  part(64_50, "cimento 64,50"),
  part(30_00, "frete 30,00"),
];

/** The notice of the 25th, said by the owner in its second message, about the proof in its first. */
export function notice(fields: Partial<Ask> = {}): Ask {
  return {
    kind: "payment-notice",
    saidIn: [2],
    about: [1],
    amount: { state: "read", value: centavos(400_00), message: 2, excerpt: "400,00" },
    what: { state: "absent" },
    parts: parts(),
    ...fields,
  };
}

/** The reimbursement the business owes the contractor for `item`, recorded under `id`. */
export function reimbursementOf(id: string, item: ReturnType<typeof gravelItem>): Obligation {
  return owed(id, item.amount / 100, {
    debtor: ownSide,
    creditor: contractor.id,
    job: "cozinha",
    purpose: { kind: "reimbursement", item: item.id },
  });
}

/** The reimbursements of the gravel, the sand and the cement, in that order. */
export const reimbursements = (): readonly [Obligation, Obligation, Obligation] => [
  reimbursementOf("reimbursement:gravel", gravelItem()),
  reimbursementOf("reimbursement:sand", sandItem()),
  reimbursementOf("reimbursement:cement", cementItem()),
];

/** The transfer of R$ 400,00 to the contractor, at noon of the 25th in São Paulo, as the bank brings it. */
export function transfer(fields: Partial<Movement> = {}): Movement {
  return invented("pix-told", {
    date: "2026-10-25T15:00:00.000Z",
    amount: centavos(400_00),
    direction: "out",
    description: "Pix enviado",
    bankDescription: "PIX ENVIADO JOANA",
    counterparty: "Joana Empreiteira",
    classification: "expense",
    ...fields,
  });
}

/** The payment of the transfer, by the business to the contractor, of no job, shown by the proof, unless `fields` say. */
export function payment(fields: Partial<Payment> = {}): Payment {
  return paid("bank-payment:told", 400, {
    payer: ownSide,
    receiver: contractor.id,
    job: undefined,
    origin: "bank",
    documents: [proofFile],
    ...fields,
  });
}

/** The link that gives the movement `transaction` as the bank evidence of the payment `id`. */
export function linkOf(id: string, transaction: string): BankEvidence {
  return { id: `bank-evidence:${transaction}`, payment: id, source: "saldo", transaction };
}

/**
 * The books of the contractor's conversation: the messages of `reimbursement-support.ts`, the cement's photo and the
 * 25th's, unless `kept` says others; the three receipts and the proof read; the three items registered; the payments
 * `payments`, by default the transfer, each linked to the movement of `links`, by default the transfer to the
 * transfer's; the obligations `obligations`, by default the three reimbursements, and the allocations `allocations`;
 * the bank holding `movements`, by default the transfer, October imported; the contractor recorded unless `people` says
 * otherwise; the files `proofs` brings, by the message's id, by default the proof the first of the 25th brings; then
 * `fields`; and the 25th read into `asks`, by default the notice, current.
 */
export function noticeBooks(
  options: {
    readonly kept?: readonly Message[];
    readonly payments?: readonly Payment[];
    readonly links?: readonly BankEvidence[];
    readonly obligations?: readonly Obligation[];
    readonly allocations?: Parameters<typeof ledgerOf>[2];
    readonly movements?: readonly Movement[];
    readonly people?: readonly Person[];
    readonly asks?: readonly Ask[];
    readonly proofs?: Readonly<Record<string, string>>;
    readonly fields?: Partial<AskedBooks>;
  } = {},
): AskedBooks {
  const extra = noticeMessages();
  const {
    kept = [...Object.values(messages()), ...Object.values(extra)],
    payments = [payment()],
    links = [linkOf("bank-payment:told", "pix-told")],
    obligations = reimbursements(),
    allocations = [],
    movements = [transfer()],
    people = [contractor],
    asks = [notice()],
    proofs = { "m-7": proofFile },
    fields = {},
  } = options;
  const items = [gravelItem(), sandItem(), cementItem()];
  const base = booksOf({ kept, items, people, asks: {} });
  const proof = readFile(
    proofFile,
    accepted(
      checkedReading({
        ...receipt,
        kind: { state: "read", value: "payment-proof", excerpt: "Comprovante de Pix" },
        total: { state: "read", value: 400_00, excerpt: "R$ 400,00" },
        items: [],
      }),
    ),
  );
  const ledger = ledgerOf(payments, obligations, allocations, items);
  const withProof: AskedBooks = {
    ...base,
    conversations: {
      ...base.conversations,
      attachments: [
        ...base.conversations.attachments,
        ...kept.flatMap((each) => {
          const file = proofs[each.message];
          return file === undefined ? [] : [fetchedFile(each, file)];
        }),
      ],
    },
    readings: [...base.readings, proof],
    ledger: { ...ledger, bankEvidence: links },
    bank: bankOf(movements, { from: "2026-10-01", to: "2026-10-31" }),
    ...fields,
  };
  return { ...withProof, days: [readOn(withProof, "2026-10-25", asks)] };
}
