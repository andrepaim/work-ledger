import { knownJobs, spelledAsKnown } from "../core/item-corrections.ts";
import { ownSide } from "../core/ledger.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { recordUse } from "../core/plan.ts";
import { planAgreement } from "../core/plans.ts";
import { defaults } from "../core/profile.ts";
import type { Records } from "../store/rows.ts";
import type { Store } from "../store/store.ts";
import { coded } from "./address-code.ts";
import { amountOf, jobOf } from "./correction-fields.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import type { Response } from "./respond.ts";

export function takePlan(store: Store, body: Uint8Array, secret: string, at: string): Response {
  const form = formFrom(body, secret);
  if (!form.ok) return form.refusal;
  const side = form.value.get("lado");
  if (side !== "pagar" && side !== "receber") return malformed;
  const result = store.change((records) => planned(records, form.value, at, side === "pagar"));
  return result.ok ? seeOther(side === "pagar" ? "/combinados?lado=pagar" : "/combinados") : result.refusal;
}

function planned(records: Records, form: URLSearchParams, at: string, out: boolean): Outcome<Records, Response> {
  const request = requestIdOf(form);
  const shape = (records.profile.settings ?? defaults).shapes.find((s) => s === form.get("forma"));
  const rawJob = form.get("obra");
  const rawAmount = form.get("valor");
  const due = form.get("data");
  if (!shape || !request || rawJob === null || rawAmount === null || due === null) return refused(malformed);
  const job = jobOf(rawJob);
  const amount = amountOf(rawAmount);
  if (!job.ok || !amount.ok) return refused(malformed);
  const people = [];
  for (const code of form.getAll("pessoa")) {
    const person = coded(records.people, code, (p) => p.id);
    if (!person || person.id === ownSide) return refused(malformed);
    people.push(person);
  }
  const count = numberOf(shape, people.length, form);
  const result = planAgreement(records, {
    shape,
    people,
    count,
    due,
    request,
    author: "owner",
    at,
    payer: out ? "own-side" : "person",
    job: spelledAsKnown(job.value, knownJobs(records.ledger, records.proposals)),
    amount: amount.value,
  });
  if (result.ok) return accepted({ ...records, ...result.value });
  return refused(
    result.refusal === "terms"
      ? malformed
      : {
          status: 409,
          type: "text/plain; charset=utf-8",
          body: "O combinado mudou. Confira os dados antes de tentar de novo.",
        },
  );
}

function numberOf(shape: string, people: number, form: URLSearchParams) {
  if (shape === "pool") return people;
  if (shape === "single" || shape === "tab") return 1;
  return Number(form.get("quantidade"));
}

export function takeUse(store: Store, body: Uint8Array, secret: string, day: string, code: string): Response {
  const fields = formFrom(body, secret);
  if (!fields.ok) return fields.refusal;
  const form = fields.value;
  const action = form.get("acao");
  const id = requestIdOf(form);
  const version = form.get("versao");
  if (!id || (action !== "usar" && action !== "desfazer") || version === null || !/^\d+$/.test(version))
    return malformed;
  const outcome = store.change<Response>((records) => {
    const { ledger } = records;
    const selected = coded(ledger.obligations, code, (o) => o.id);
    if (selected?.plan?.shape !== "pack")
      return refused({ status: 404, type: "text/plain; charset=utf-8", body: "Pacote não encontrado." });
    const plan = recordUse(selected.plan, Number(version), { id, action, day });
    if (!plan)
      return refused({
        status: 409,
        type: "text/plain; charset=utf-8",
        body: "Confira o saldo do pacote e tente de novo.",
      });
    return accepted({
      ...records,
      ledger: { ...ledger, obligations: ledger.obligations.map((o) => (o === selected ? { ...o, plan } : o)) },
    });
  });
  return outcome.ok ? seeOther(`/combinados/${code}`) : outcome.refusal;
}
