import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { close, reopen, type SettlementAction } from "../core/settlements.ts";
import { statementsFor } from "../core/statements.ts";
import type { Records } from "../store/rows.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import { addressOf, periodPairs } from "./period-query.ts";
import { frameOf, notFound, page, type Response, type View } from "./respond.ts";
import { statementCode, statementPage, statementPerson } from "./statement-page.ts";
import { statementPeriod } from "./statement-period.ts";

type Closing = { readonly action: SettlementAction; readonly token: string; readonly reason: string };
type NotClosed = { readonly records: Records; readonly status: 404 | 409 | 422 };

/** The owner posts the code of the displayed snapshot, never the amounts or the raw ids of its lines. */
export function closingOf(body: Uint8Array, secret: string): Outcome<Closing, Response> {
  const form = formFrom(body, secret);
  if (!form.ok) return form;
  const fields = form.value;
  const token = fields.get("acerto");
  const action = fields.get("acao");
  if (requestIdOf(fields) === undefined || !token || (action !== "fechar" && action !== "reabrir"))
    return refused(malformed);
  return accepted({ action: action === "fechar" ? "close" : "reopen", token, reason: fields.get("motivo") ?? "" });
}

/** The transaction rebuilds the current lines. Even a second submit of the same version cannot close it twice. */
export function closed(records: Records, code: string, asked: Closing): Outcome<Records, NotClosed> {
  const person = statementPerson(records, code);
  if (!person) return refused({ records, status: 404 });
  const { ledger, settlements } = records;
  const current = statementsFor(ledger, settlements, person.person.id).find(
    (each) => statementCode(each) === asked.token,
  );
  if (!current) return refused({ records, status: 409 });
  const { settlement, lines } = current;
  const revision = settlement.revision;
  const changed =
    asked.action === "close"
      ? close(ledger, settlement, { revision, obligations: lines.map((line) => line.obligation) })
      : reopen(settlement, { revision, reason: asked.reason });
  if (!changed.ok) return refused({ records, status: changed.refusal.reason === "reason-missing" ? 422 : 409 });
  const next = settlements.includes(settlement)
    ? settlements.map((each) => (each === settlement ? changed.value : each))
    : [...settlements, changed.value];
  return accepted({ ...records, settlements: next });
}

export function closingAnswer(outcome: Outcome<Records, NotClosed>, code: string, query: string, view: View): Response {
  const period = statementPeriod(
    outcome.ok ? outcome.value.profile : outcome.refusal.records.profile,
    query,
    view.today,
  );
  if (outcome.ok) return seeOther(addressOf(`/extrato/${code}`, periodPairs(period)));
  const { records, status } = outcome.refusal;
  const frame = frameOf(records, view);
  const alert =
    status === 422 ? "Informe o motivo para reabrir." : "O fechamento mudou. Confira os valores e tente de novo.";
  const content = statementPage(records, code, period, view.keys, alert);
  return content === undefined ? notFound(frame) : page(frame, content, status);
}
