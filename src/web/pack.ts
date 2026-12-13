import type { Obligation } from "../core/ledger.ts";
import { used } from "../core/plan.ts";
import { addressCode } from "./address-code.ts";
import { type FormKeys, hiddenField, requestFields } from "./form-fields.ts";
import { formatDay } from "./format.ts";

export function packSection({ plan, id }: Obligation, keys: FormKeys): string {
  if (plan?.shape !== "pack") return "";
  const history = plan.usage ?? [];
  const n = used(history);
  const rows = history.map(
    ({ day, action }) => `<li>${formatDay(day)} · ${action === "usar" ? "Uso registrado" : "Uso desfeito"}</li>`,
  );
  return (
    '<section class="sheet deal-payments"><h2>Uso do pacote</h2>' +
    `<p>${plan.count - n} de ${plan.count} unidades disponíveis</p><ol>${rows.join("")}</ol>` +
    `<form class="actions" method="post" action="/combinados/${addressCode(id)}">` +
    requestFields(keys) +
    hiddenField("versao", String(history.length)) +
    (n < plan.count ? '<button class="btn primary" name="acao" value="usar">Registrar uso</button>' : "") +
    (n > 0 ? '<button class="btn" name="acao" value="desfazer">Desfazer último uso</button>' : "") +
    "</form></section>"
  );
}
