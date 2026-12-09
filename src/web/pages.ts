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
main.wide { max-width: 72rem; }
main.wide > dl { max-width: 24rem; }
nav a { margin-right: 1rem; }
table { border-collapse: collapse; width: 100%; background: #fff; }
th, td { text-align: left; vertical-align: top; padding: 0.4rem 0.6rem; border-bottom: 1px solid #dedcd6; }
.amount { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.beside { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem; align-items: start; }
@media (max-width: 50rem) { .beside { grid-template-columns: minmax(0, 1fr); } }
.file img { display: block; max-width: 100%; height: auto; }
.file iframe { display: block; width: 100%; height: 80vh; border: 1px solid #dedcd6; }
dl.fields { grid-template-columns: auto minmax(0, 1fr); }
dl.fields dd { text-align: left; white-space: normal; }
h3 { font-size: 0.95rem; margin: 1rem 0 0.25rem; }
.excerpt { display: block; white-space: pre-wrap; overflow-wrap: anywhere; color: #57606a; font-size: 0.9rem; border-left: 3px solid #dedcd6; padding-left: 0.5rem; margin: 0.25rem 0; }
.missing { color: #8a5a00; }
.remarks, .messages { list-style: none; padding-left: 0; }
code { overflow-wrap: anywhere; }
`;

/**
 * `text` as a page shows it, in its content or in an attribute: each character that markup gives a meaning to is
 * written as its reference, so nothing in it becomes markup.
 */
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

/**
 * The home page: the jobs, each linking to its summary, or when no business is named, how to name the one whose view
 * the summaries show; and the documents read.
 */
export function jobsPage(jobs: readonly string[] | undefined): string {
  return page("Obras", `<h1>Obras</h1>${jobsList(jobs)}<p><a href="/documentos">Documentos lidos</a></p>`);
}

function jobsList(jobs: readonly string[] | undefined): string {
  if (jobs === undefined) {
    return "<p>Nenhum negócio foi informado: para ver o resumo das obras, abra a aplicação com --business e o nome do negócio.</p>";
  }
  const links = jobs.map((job) => `<li><a href="${escapeHtml(jobPath(job))}">${escapeHtml(job)}</a></li>`);
  return links.length === 0 ? "<p>Nenhuma obra ainda.</p>" : `<ul>${links.join("")}</ul>`;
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

/** A page of the application, titled `title`, holding `body`; a wide one has room for a table or two columns. */
export function page(title: string, body: string, wide = false): string {
  return (
    `<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(title)}</title><link rel="stylesheet" href="/estilo.css"></head>` +
    `<body><main${wide ? ' class="wide"' : ""}>${body}</main></body></html>\n`
  );
}
