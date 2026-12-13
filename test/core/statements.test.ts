import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import { decide, suggest, undoRefusal } from "../../src/core/proposals.ts";
import { close, reopen } from "../../src/core/settlements.ts";
import { statementsFor } from "../../src/core/statements.ts";
import { emptyRecords } from "../../src/store/rows.ts";
import { accepted, allocation, ledgerOf, owed, paid } from "./support.ts";

const job = "obra, 3";
const client = "person-1";
const fields = { debtor: client, creditor: ownSide, job };
const first = owed("one", 35, fields);
const second = owed("two", 100, fields);
const payment = paid("payment", 50, { payer: client, receiver: ownSide, job });
const share = allocation(payment, second, 50);
const unrelated = owed("other", 55, { ...fields, debtor: "person-2" });
const outgoing = owed("out", 12, { ...fields, debtor: ownSide, creditor: client });
const another = owed("three", 20, { ...fields, job: "obra, 4" });
const ledger = ledgerOf([payment], [first, unrelated, another, second, outgoing], [share]);

describe("accept-person-statements: undated agreements close separately for each person, job and direction", () => {
  it("keeps both directions, job and entry distinct and counts only active shares", () => {
    const statements = statementsFor(ledger, [], client);
    const id = (job: string, out: boolean) => `statement:${JSON.stringify([client, job, out])}`;
    expect(statements.map(({ settlement, lines, out }) => [settlement.id, settlement.job, out, lines])).toEqual([
      [
        id(job, false),
        job,
        false,
        [
          { obligation: "one", amount: 3500, allocations: [] },
          { obligation: "two", amount: 10000, allocations: [share] },
        ],
      ],
      [id("obra, 4", false), "obra, 4", false, [{ obligation: "three", amount: 2000, allocations: [] }]],
      [id(job, true), job, true, [{ obligation: "out", amount: 1200, allocations: [] }]],
    ]);
    const [firstStatement] = statements;
    if (!firstStatement) throw new Error("missing statement");
    const closed = accepted(close(ledger, firstStatement.settlement, { revision: 1, obligations: ["one", "two"] }));
    const changed = statementsFor({ ...ledger, withdrawals: [share.id] }, [closed], client);
    expect(changed[0]?.settlement).toEqual(closed);
    expect(changed[0]?.lines[1]?.allocations).toEqual([]);
    expect(changed.slice(1)).toEqual(statements.slice(1));
    expect(statementsFor(ledger, [closed], "person-2")[0]?.settlement.closed).toEqual([]);
    expect(statementsFor(ledger, [closed], "nobody")).toEqual([]);
  });
  it("keeps the evidence of every closed version when deciding whether an undo is possible", () => {
    const otherPayment = paid("old", 10, { payer: client, receiver: ownSide, job });
    const existing = owed("earlier", 15, fields);
    const initial = {
      ...emptyRecords,
      ledger: ledgerOf([payment, otherPayment], [second, existing], [allocation(otherPayment, existing, 10)]),
    };
    const books = accepted(
      suggest(initial, {
        id: "question",
        changes: [
          { kind: "record-obligation", obligation: first },
          { kind: "allocate", allocation: share },
        ],
      }),
    );
    const command = {
      id: "decision",
      proposal: "question",
      expectedVersion: 1,
      action: "confirm",
      at: "2026-01-01T00:00:00.000Z",
      author: "owner",
    } as const;
    const confirmed = accepted(decide(books, command));
    const [statement] = statementsFor(confirmed.ledger, [], client);
    if (!statement) throw new Error("missing statement");
    expect(undoRefusal(confirmed, "question")).toBeUndefined();
    const before = accepted(close(confirmed.ledger, statement.settlement, { revision: 1, obligations: ["earlier"] }));
    expect(undoRefusal({ ...confirmed, settlements: [before] }, "question")).toBeUndefined();
    const reopened = accepted(reopen(before, { revision: 1, reason: "acréscimo" }));
    for (const [index, key] of [
      [0, "one"],
      [1, "two"],
    ] as const) {
      const version = accepted(close(confirmed.ledger, reopened, { revision: 2, obligations: ["earlier", key] }));
      const revised = accepted(reopen(version, { revision: 2, reason: "este mês" }));
      for (const settlement of [version, revised]) {
        const kept = { ...confirmed, settlements: [settlement] };
        const refusal = { reason: "reverse-refused", index, refusal: { reason: "in-settlement" } };
        expect(undoRefusal(kept, "question")).toEqual(refusal);
        expect(decide(kept, { ...command, id: "undo", action: "undo", expectedVersion: 2 })).toEqual({
          ok: false,
          refusal,
        });
      }
    }
  });
});
