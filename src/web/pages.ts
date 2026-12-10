import type { Centavos } from "../core/money.ts";
import type { Flow, JobTotals } from "../core/totals.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import type { Page } from "./shell.ts";

// The pages of the jobs, in Portuguese. Everything that comes from the data goes through `escapeHtml` before it enters
// a page.

/** The address of a job's summary. */
export function jobPath(job: string): string {
  return `/obras/${encodeURIComponent(job)}`;
}

/**
 * The list of the jobs, at `/obras`: each links to its summary; or, when no business is named, how to name the one
 * whose view the summaries show.
 */
export function jobsPage(jobs: readonly string[] | undefined): Page {
  return { title: "Obras", screen: "jobs", content: `<h1>Obras</h1>${jobsList(jobs)}` };
}

function jobsList(jobs: readonly string[] | undefined): string {
  if (jobs === undefined) {
    return (
      '<p class="sheet empty">Nenhum negócio foi informado: para ver o resumo das obras, abra a aplicação com ' +
      "--business e o nome do negócio.</p>"
    );
  }
  const links = jobs.map(
    (job) => `<li><a href="${escapeHtml(jobPath(job))}">${escapeHtml(job)}${icon("right")}</a></li>`,
  );
  return links.length === 0
    ? '<p class="sheet empty">Nenhuma obra ainda.</p>'
    : `<ul class="sheet rows">${links.join("")}</ul>`;
}

/** The summary of a job: what was received, what was paid and the advances to recover, side by side, never added. */
export function summaryPage(job: string, totals: JobTotals): Page {
  const costs = totals.paid.total === 0 ? "Cobertura dos custos ainda não informada." : "Custos registrados até agora.";
  return {
    title: job,
    screen: "jobs",
    content:
      `<a class="back" href="/obras">${icon("left")}Obras</a><h1>${escapeHtml(job)}</h1><div class="figures">` +
      `<section class="sheet"><h2>Recebido</h2>${flow(totals.received, "Material reembolsado")}</section>` +
      `<section class="sheet"><h2>Pago a fornecedores e equipe</h2>${flow(totals.paid, "Reembolsos pagos")}` +
      `<p class="note">${costs}</p></section>` +
      `<section class="sheet"><h2>Adiantamentos a recuperar</h2>` +
      `<p class="figure">${amount(totals.advancesToRecover)}</p>` +
      `<p class="note">Material que você pagou e ainda não foi reembolsado.</p></section></div>` +
      `<p class="after">Recebido e pago aparecem lado a lado e não são somados em um resultado.</p>`,
  };
}

/** The page for an address the application does not know, which belongs to no screen. */
export function notFoundPage(): Page {
  return { title: "Página não encontrada", screen: undefined, content: "<h1>Página não encontrada</h1>" };
}

/** A flow's total, then each part that has an amount, then how much of it rests on a statement alone. */
function flow(amounts: Flow, reimbursements: string): string {
  const parts: readonly (readonly [string, Centavos])[] = [
    ["Empreitada", amounts.contract],
    ["Serviços", amounts.service],
    [reimbursements, amounts.reimbursement],
    ["A identificar", amounts.toIdentify],
  ];
  const shown = parts
    .filter(([, value]) => value !== 0)
    .map(([label, value]) => `<div><dt>${label}</dt><dd>${amount(value)}</dd></div>`);
  const declared =
    amounts.declared === 0
      ? ""
      : `<p class="note">Dos quais ${amount(amounts.declared)} informados por você, sem confirmação do banco.</p>`;
  return `<p class="figure">${amount(amounts.total)}</p><dl class="parts">${shown.join("")}</dl>${declared}`;
}
