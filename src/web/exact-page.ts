import type { Match } from "../core/exact.ts";
import { ownSide } from "../core/ledger.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { paymentLine, terms } from "./agreements.ts";
import { type FormKeys, hiddenField, requestFields } from "./form-fields.ts";
import { escapeHtml } from "./markup.ts";

export function exactPath() {
  return "/conferir/exatos";
}

export function stamp(matches: readonly Match[]): string {
  return addressCode(JSON.stringify(matches));
}

export function exactTitle(count: number) {
  return count === 1
    ? "1 pagamento bate exatamente com o combinado."
    : `${count} pagamentos batem exatamente com os combinados.`;
}
export function exactBanner(records: Records, matches: readonly Match[], keys: FormKeys) {
  const lines = matches.map(
    ({ payment, obligation, person, amount }) =>
      `<li><a href="/combinados/${addressCode(obligation.id)}">${escapeHtml(obligation.job)}</a>${terms(obligation)} · ${payment.receiver === ownSide ? "Recebido de" : "Pago a"} ${escapeHtml(person.name)} · ` +
      paymentLine(records, payment, amount) +
      "</li>",
  );
  return (
    '<section class="exact sheet">' +
    `<h2>${exactTitle(lines.length)}</h2><details><summary>Ver um por um</summary><ol>${lines.join("")}</ol></details>` +
    `<form method="post" action="${exactPath()}">` +
    requestFields(keys) +
    hiddenField("lote", stamp(matches)) +
    `<button class="btn primary">${lines.length === 1 ? "Confirmar pagamento" : `Confirmar os ${lines.length}`}</button></form></section>`
  );
}
