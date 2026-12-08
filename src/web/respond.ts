import { jobs, jobTotals } from "../core/totals.ts";
import type { Records } from "../store/rows.ts";
import { jobsPage, notFoundPage, stylesheet, summaryPage } from "./pages.ts";

export type Request = { readonly method: string; readonly path: string };

export type Response = { readonly status: number; readonly type: string; readonly body: string };

const html = "text/html; charset=utf-8";

/** What the application answers to a request, given the records and the business whose view it shows. */
export function respond(records: Records, business: string, request: Request): Response {
  if (request.method !== "GET") {
    return { status: 405, type: "text/plain; charset=utf-8", body: "Método não permitido." };
  }
  if (request.path === "/estilo.css") {
    return { status: 200, type: "text/css; charset=utf-8", body: stylesheet };
  }
  const known = jobs(records.ledger);
  if (request.path === "/") {
    return { status: 200, type: html, body: jobsPage(known) };
  }
  const job = jobIn(request.path);
  if (job !== undefined && known.includes(job)) {
    return { status: 200, type: html, body: summaryPage(job, jobTotals(records.ledger, business, job)) };
  }
  return { status: 404, type: html, body: notFoundPage() };
}

/** The job a summary address names, if the address is one. */
function jobIn(path: string): string | undefined {
  const prefix = "/obras/";
  if (!path.startsWith(prefix)) {
    return undefined;
  }
  try {
    return decodeURIComponent(path.slice(prefix.length));
  } catch {
    return undefined;
  }
}
