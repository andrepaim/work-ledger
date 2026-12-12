import type { Ask } from "../../src/core/asks.ts";
import type { Message } from "../../src/core/conversation.ts";
import type { Item } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Person } from "../../src/core/people.ts";
import type { AskedBooks } from "../../src/core/reimbursement-asks.ts";
import { booksOf, messages, said } from "./reimbursement-support.ts";

// The contractor of `reimbursement-support.ts` settling with the owner, on 22 October 2026, an amount for a stage of
// the work: the contractor says it, the owner closes it. Every name, number, id, text and amount here is invented.

/** The owner, as the sender of a message. */
const owner = { fromOwner: true, sender: "5500000000070@s.whatsapp.net", senderName: undefined } as const;

/** The messages of the 22nd: the contractor's amount for the stage, and the owner closing it. */
export const stageMessages = () => ({
  stage: said("m-20", "2026-10-22T12:00:00Z", "A etapa do reboco fica em 6.000,00"),
  closed: said("m-21", "2026-10-22T12:05:00Z", "Fechado, pode começar segunda", owner),
});

/** The amount settled on the 22nd, said in its two messages, R$ 6.000,00 for the stage of the plaster. */
export function stageAsk(fields: Partial<Ask> = {}): Ask {
  return {
    kind: "agreed-amount",
    saidIn: [1, 2],
    about: [],
    amount: { state: "read", value: centavos(6_000_00), message: 1, excerpt: "6.000,00" },
    what: { state: "read", message: 1, excerpt: "etapa do reboco" },
    parts: [],
    ...fields,
  };
}

/**
 * The books of the contractor's conversation with the 22nd's messages, or `kept`, the contractor recorded unless
 * `people` says otherwise, the items `items`, by default none, the 22nd read into `asks`, by default the amount settled, and each day of `more` read into
 * its asks too, then `fields`.
 */
export function stageBooks(
  options: {
    readonly kept?: readonly Message[];
    readonly people?: readonly Person[];
    readonly items?: readonly Item[];
    readonly asks?: readonly Ask[];
    readonly more?: Readonly<Record<string, readonly Ask[]>>;
    readonly fields?: Partial<AskedBooks>;
  } = {},
): AskedBooks {
  const {
    kept = [...Object.values(messages()), ...Object.values(stageMessages())],
    asks = [stageAsk()],
    more = {},
  } = options;
  return booksOf({
    kept,
    items: options.items ?? [],
    ...(options.people === undefined ? {} : { people: options.people }),
    asks: { ...more, "2026-10-22": asks },
    fields: options.fields ?? {},
  });
}
