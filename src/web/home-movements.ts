import { currentLinkTo } from "../core/evidence.ts";
import { activeAllocations, type Ledger, ownSide } from "../core/ledger.ts";
import { sum } from "../core/money.ts";
import type { MoneyRow } from "../core/money-moved.ts";
import type { Records } from "../store/rows.ts";
import { amount } from "./markup.ts";
import { movementStatus } from "./movement-status.ts";

/** Use the same period, account exclusions and review state as Dinheiro. */
export function homeMovements(records: Records, rows: readonly MoneyRow[]) {
  const status = movementStatus(records);
  const missing = { in: 0, out: 0 };
  for (const row of rows) {
    if (status(row)?.kind === "sem-explicacao") missing[row.movement.direction]++;
  }
  const repaid = passThrough(records.ledger, rows);
  return {
    entradas: detail(missing.in),
    saidas: detail(missing.out),
    note: repaid === 0 ? "" : `<p class="line">Do que entrou, ${amount(repaid)} são repasses de despesas.</p>`,
  };
}
function detail(count: number) {
  return count === 0 ? "" : `<span class="count"> · ${count} sem explicação</span>`;
}

/** Only the allocated share of an incoming payment can explain a reimbursement. */
function passThrough(ledger: Ledger, rows: readonly MoneyRow[]) {
  const charges = new Set(
    ledger.obligations.filter((o) => o.purpose.kind === "reimbursement" && o.creditor === ownSide).map((o) => o.id),
  );

  const received = new Set(
    rows
      .filter((r) => r.own === undefined && r.movement.direction === "in")
      .map((r) => currentLinkTo(ledger, r.movement)?.payment),
  );
  return sum(
    activeAllocations(ledger)
      .filter((a) => charges.has(a.obligation) && received.has(a.payment))
      .map((a) => a.amount),
  );
}
