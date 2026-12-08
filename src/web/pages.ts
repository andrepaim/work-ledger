import type { Centavos } from "../core/money.ts";
import type { Flow, JobTotals } from "../core/totals.ts";
import { formatReais } from "./format.ts";

// The pages, in Portuguese. Everything that comes from the data goes through `escapeHtml` before it enters a page.

export const stylesheet = `
body { margin: 0; background: #f6f5f2; color: #1f2328; font-family: system-ui, sans-serif; line-height: 1.5; }
main { max-width: 40rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
h1 { font-size: 1.6rem; margin: 0.5rem 0 1.5rem; }
h2 { font-size: 1rem; margin: 0; font-weight: 600; }
a { color: #0b57d0; }
section { background: #fff; border: 1px solid #dedcd6; border-radius: 0.5rem; padding: 1rem 1.25rem; margin-bottom: 1rem; }
.total { font-size: 1.8rem; font-weight: 600; margin: 0.25rem 0; white-space: nowrap; }
dl { display: grid; grid-template-columns: 1fr auto; gap: 0.25rem 1rem; margin: 0.5rem 0 0; }
dt { color: #57606a; }
dd { margin: 0; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.note { color: #57606a; font-size: 0.9rem; margin: 0.5rem 0 0; }
ul { padding-left: 1.25rem; }
`;

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** The address of a job's summary. */
export function jobPath(job: string): string {
  return `/obras/${encodeURIComponent(job)}`;
}

export function jobsPage(jobs: readonly string[]): string {
  const links = jobs.map((job) => `<li><a href="${escapeHtml(jobPath(job))}">${escapeHtml(job)}</a></li>`);
  const list = links.length === 0 ? "<p>Nenhuma obra ainda.</p>" : `<ul>${links.join("")}</ul>`;
  return page("Obras", `<h1>Obras</h1>${list}`);
}

export function summaryPage(job: string, totals: JobTotals): string {
  const costs = totals.paid.total === 0 ? "Cobertura dos custos ainda não informada." : "Custos registrados até agora.";
  return page(
    job,
    `<p><a href="/">Obras</a></p><h1>${escapeHtml(job)}</h1>` +
      `<section><h2>Recebido</h2>${flow(totals.received, "Material reembolsado")}</section>` +
      `<section><h2>Pago a fornecedores e equipe</h2>${flow(totals.paid, "Reembolsos pagos")}` +
      `<p class="note">${costs}</p></section>` +
      `<section><h2>Adiantamentos a recuperar</h2><p class="total">${formatReais(totals.advancesToRecover)}</p>` +
      `<p class="note">Material que você pagou e ainda não foi reembolsado.</p></section>` +
      `<p class="note">Recebido e pago aparecem lado a lado e não são somados em um resultado.</p>`,
  );
}

export function notFoundPage(): string {
  return page("Página não encontrada", `<h1>Página não encontrada</h1><p><a href="/">Voltar para as obras</a></p>`);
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
    .filter(([, amount]) => amount !== 0)
    .map(([label, amount]) => `<dt>${label}</dt><dd>${formatReais(amount)}</dd>`);
  const declared =
    amounts.declared === 0
      ? ""
      : `<p class="note">Dos quais ${formatReais(amounts.declared)} informados por você, sem confirmação do banco.</p>`;
  return `<p class="total">${formatReais(amounts.total)}</p><dl>${shown.join("")}</dl>${declared}`;
}

function page(title: string, body: string): string {
  return (
    `<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(title)}</title><link rel="stylesheet" href="/estilo.css"></head>` +
    `<body><main>${body}</main></body></html>\n`
  );
}
