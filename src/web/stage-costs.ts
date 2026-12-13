import { type Obligation, ownSide } from "../core/ledger.ts";
import { centavos } from "../core/money.ts";
import { defaults } from "../core/profile.ts";
import { jobTotals } from "../core/totals.ts";
import type { Records } from "../store/rows.ts";
import { amount, escapeHtml } from "./markup.ts";

/** All payments belonging to this job are in scope. A stage by itself cannot account for shared costs. */
export function stageCosts(records: Records, { job, plan }: Obligation): string {
  if (plan?.shape !== "staged") return "";
  const settings = records.profile.settings ?? defaults;
  const { received, paid, advancesToRecover } = jobTotals(records.ledger, ownSide, job);
  const work = centavos(received.contract + received.service);
  const costs = centavos(paid.service + paid.contract);
  const result =
    received.toIdentify || paid.toIdentify
      ? "<h2>Valores em aberto</h2><p>Falta identificar pagamentos antes de calcular o resultado.</p>"
      : "<h2>Quanto ficou comigo</h2>" +
        `<p class="figure">${amount(centavos(work - costs))}</p><p>Recebido pelo trabalho · ${amount(work)}</p>` +
        `<p>Custos seus · ${amount(costs)}</p><p class="note">Os repasses não entram nesta conta.</p>`;
  const pass = settings.costs
    ? '<section class="sheet"><h2>Custos repassados</h2>' +
      `<p>Reembolsado · ${amount(received.reimbursement)}</p><p>A recuperar · ${amount(advancesToRecover)}</p></section>`
    : "";
  const team = settings.team
    ? '<section class="sheet"><h2>Pagamentos a fornecedores e equipe</h2>' +
      `<p>Serviços pagos · ${amount(paid.service)}</p><p>Contratos pagos · ${amount(paid.contract)}</p></section>`
    : "";
  return (
    `<h2 class="section-title">Todas as etapas · ${escapeHtml(job)}</h2><div class="stage-costs">` +
    `<section class="sheet">${result}</section>${pass}${team}</div>`
  );
}
