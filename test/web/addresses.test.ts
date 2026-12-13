import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { appearancesOf } from "../../src/core/appearances.ts";
import type { Message } from "../../src/core/conversation.ts";
import { dayOf } from "../../src/core/conversation-day.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import { keyOf } from "../../src/core/entries.ts";
import { everyone } from "../../src/core/everyone.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { type Identifier, nameKey } from "../../src/core/people.ts";
import { defaultWorkWord } from "../../src/core/profile.ts";
import type { Change, Proposal } from "../../src/core/proposals.ts";
import { jobs } from "../../src/core/totals.ts";
import { dayHash } from "../../src/store/day-hash.ts";
import type { Records } from "../../src/store/rows.ts";
import { agreed, agreementAnswer } from "../../src/web/agreeing.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { owned, owningAnswer } from "../../src/web/owning.ts";
import { pairCode, pairsOf } from "../../src/web/pairs.ts";
import { paid, payingOf, paymentAnswer } from "../../src/web/payment.ts";
import { profilingAnswer, saved } from "../../src/web/profiling.ts";
import { registered, registeringOf, registrationAnswer } from "../../src/web/registration.ts";
import { reimbursementCode, reimbursementsOf } from "../../src/web/reimbursements.ts";
import { reimbursed, reimbursingAnswer, reimbursingOf } from "../../src/web/reimbursing.ts";
import { renamed, renamingAnswer } from "../../src/web/renaming.ts";
import { type Response, respond, type View } from "../../src/web/respond.ts";
import { settled, settlementAnswer } from "../../src/web/settling.ts";
import { fetchedFile } from "../core/conversation-support.ts";
import { readDay } from "../core/day-support.ts";
import { readFile } from "../core/reading-support.ts";
import { ledgerOf, paid as paidBy } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import {
  codeOf,
  contents,
  gravel,
  holding,
  itemProposal,
  kept,
  keys,
  late,
  png,
  proposedItem,
  readingOf,
  readKind,
  recordsOf,
  sand,
  walkTimeout,
} from "./support.ts";

// The addresses the application writes, over invented records whose names, job names, identifiers and ids are any
// text: a link, a form's action and a redirect hold none of them, only the code of what they name. Every text here is
// invented.

/** Every text of the records that names someone or something, and the ids the records give them. */
type Texts = {
  readonly business: string;
  readonly job: string;
  readonly otherJob: string;
  readonly supplierName: string;
  readonly description: string;
  readonly personId: string;
  readonly personName: string;
  readonly otherPersonId: string;
  readonly otherPersonName: string;
  readonly sender: string;
  readonly senderName: string;
  readonly stranger: string;
  readonly counterparty: string;
  readonly shop: string;
  readonly partyName: string;
  readonly newPersonProposalId: string;
  readonly newPersonId: string;
  readonly newPersonName: string;
  readonly addedId: string;
  readonly rejectedId: string;
  readonly otherProposalId: string;
};

/** The tax numbers of the records, which no address may hold either. */
const personTax = "12345678909";
const otherTax = "98765432100";

const chat = (value: string): Identifier => ({ kind: "chat-sender", source: "wacli", value });
const tax = (value: string): Identifier => ({ kind: "tax-number", value });
const name = (value: string): Identifier[] => {
  const key = nameKey(value);
  return key === undefined ? [] : [{ kind: "name", value: key }];
};

const at = "2026-12-10T17:05:00.000Z";

/** A proposal under `id` holding `changes`, waiting unless `decision` decided it. */
const proposalOf = (id: string, changes: readonly Change[], decision?: "confirm" | "reject"): Proposal =>
  decision === undefined
    ? { id, state: "suggested", version: 1, changes, decisions: [] }
    : {
        id,
        state: decision === "confirm" ? "confirmed" : "rejected",
        version: 2,
        changes,
        decisions: [{ id: "decidida", proposal: id, expectedVersion: 1, author: "owner", at, action: decision }],
      };

/**
 * Records whose texts are `texts`: the gravel's receipt sent by a named sender, a person recorded with their id and a
 * tax number, read with that tax number and a party's name that another person holds, so that the party is of more than
 * one person; the sand's photo sent by a stranger with no name; a counterparty at the bank, one of whose movements is
 * of the gravel's total near its date, and a shop no question is about, which may be registered and which a proof of
 * payment sent late names, with one movement of its total near its date, a pair; an item recorded for a job from a
 * confirmed proposal and one recorded for another; a payment the business made to the person, by their word, of no
 * job, which may be of an agreement the business pays them; and, waiting, an item for the job from the quote, a new person, an identifier for the person, a proposal of
 * no screen of its own beside a rejected one, and an item for the job from the gravel's receipt; and the Friday read,
 * the named sender asking in it to be paid back for the gravel's receipt.
 */
function recordsHolding(texts: Texts): Records {
  const records = recordsWithout(texts);
  const day = dayOf(records.conversations, records.readings, {
    conversation: gravel.conversation,
    day: "2026-01-09",
    zone: jobTimeZone,
  });
  const number = day?.messages.find(({ id }) => id === gravel.message)?.number ?? 0;
  const ask = {
    kind: "reimbursement",
    saidIn: [number],
    about: [number],
    amount: { state: "absent" },
    what: { state: "absent" },
    parts: [],
  } as const;
  const days =
    day === undefined
      ? []
      : [readDay("2026-01-09", dayHash(day), { asks: [ask] }, { conversation: gravel.conversation })];
  return { ...records, days };
}

/** The records of `recordsHolding`, but for the days read. */
function recordsWithout(texts: Texts): Records {
  const named: Message = { ...gravel, sender: texts.sender, senderName: texts.senderName };
  const stranger: Message = { ...sand, sender: texts.stranger, senderName: undefined };
  const said = (value: string) => ({ state: "read", value, excerpt: "x" }) as const;
  const reading = readingOf({ receiver: { name: said(texts.partyName), taxNumber: said(personTax) } });
  const recorded = proposedItem(contents.gravel, {
    job: texts.job,
    supplierName: texts.supplierName,
    description: texts.description,
  });
  const confirmed = proposedItem(contents.sand, { job: texts.otherJob });
  const proof = readingOf({
    kind: readKind("payment-proof"),
    total: { state: "read", value: centavos(333_00), excerpt: "x" },
    date: said("2026-01-09"),
    receiver: { name: said(texts.shop), taxNumber: { state: "absent" } },
  });
  return {
    ...recordsOf({
      observations: [kept(named), kept(stranger), kept(late)],
      attachments: [
        fetchedFile(named, contents.gravel),
        fetchedFile(stranger, contents.sand),
        fetchedFile(late, contents.late),
      ],
      readings: [readFile(contents.gravel, reading), readFile(contents.late, proof)],
      proposals: [
        itemProposal(proposedItem(contents.quote, { job: texts.job })),
        proposalOf(itemProposal(confirmed).id, [{ kind: "record-item", item: confirmed }], "confirm"),
        proposalOf(texts.newPersonProposalId, [
          {
            kind: "record-person",
            person: { id: texts.newPersonId, name: texts.newPersonName, identifiers: [chat(texts.stranger)] },
          },
        ]),
        proposalOf(texts.addedId, [
          { kind: "add-identifier", person: texts.personId, identifier: name(texts.counterparty)[0] ?? tax(otherTax) },
        ]),
        proposalOf(
          texts.rejectedId,
          [{ kind: "add-identifier", person: texts.otherPersonId, identifier: tax(otherTax) }],
          "reject",
        ),
        proposalOf(texts.otherProposalId, [{ kind: "withdraw", allocation: "a" }]),
        itemProposal(proposedItem(contents.gravel, { job: texts.job })),
      ],
    }),
    ledger: ledgerOf(
      [
        paidBy(`pagamento:${texts.personId}`, 700, {
          payer: ownSide,
          receiver: texts.personId,
          job: undefined,
          origin: "statement",
        }),
      ],
      [],
      [],
      [recorded, confirmed],
    ),
    bank: bankOf([
      invented("t-1", { counterparty: texts.counterparty }),
      invented("t-2", { counterparty: texts.counterparty, amount: centavos(480_00), date: "2026-01-11T15:00:00.000Z" }),
      invented("t-3", { counterparty: texts.shop }),
      invented("t-4", { counterparty: texts.shop, amount: centavos(480_00), date: "2026-01-11T18:00:00.000Z" }),
      invented("t-5", {
        counterparty: texts.shop,
        amount: centavos(333_00),
        date: "2026-01-10T15:00:00.000Z",
        direction: "out",
        classification: "expense",
      }),
    ]),
    people: [
      { id: texts.personId, name: texts.personName, identifiers: [chat(texts.sender), tax(personTax)] },
      { id: texts.otherPersonId, name: texts.otherPersonName, identifiers: name(texts.partyName) },
    ],
  };
}

/** The view of the records: the business named, the gravel's file, and the tests' secret and id of a decision. */
const viewOf = (texts: Texts): View => ({
  business: texts.business,
  file: holding({ [contents.gravel]: png }),
  today: "2026-01-10",
  keys,
});

/** The answer to a GET of `address`, a path and maybe a query and a place in the page, which a browser does not send. */
const get = (records: Records, view: View, address: string) => {
  const [path = "", query = ""] = String(address.split("#")[0]).split(/(?=\?)/);
  return respond(records, view, { method: "GET", path, query });
};

/** Every address a page links to, asks for or sends a form to, its entities read back: each `href`, `src` and `action`. */
const addressesIn = (page: string) =>
  [...page.matchAll(/ (?:href|src|action|formaction)="([^"]*)"/g)].map((match) =>
    String(match[1]).replaceAll("&amp;", "&"),
  );

/** Whether an address is a page of the application, to be followed. */
const followed = (address: string) =>
  /^\/(\?|$)|^\/(conferir|pessoas|extrato|combinados|obras|documentos|dinheiro|perfil)(\/|\?|$)/.test(address);

/**
 * A form sent with POST: its address, its version, the value of each of its buttons, the movement it names, if it
 * names one, where it says to go back to, if it says, and what its fields of text hold, their references to characters
 * read back.
 */
type Posted = {
  readonly action: string;
  readonly version: string;
  readonly buttons: readonly string[];
  readonly movement: string | undefined;
  readonly back: string | undefined;
  readonly fields: Readonly<Record<string, string>>;
};

const references: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };

const postedIn = (page: string): readonly Posted[] =>
  [...page.matchAll(/<form class="[^"]*" method="post" action="([^"]*)">(.*?)<\/form>/g)].map((match) => ({
    action: String(match[1]),
    version: String(/name="versao" value="([^"]*)"/.exec(String(match[2]))?.[1]),
    buttons: [...String(match[2]).matchAll(/<button [^>]*value="([^"]*)"/g)].map((button) => String(button[1])),
    movement: /name="movimento" value="([^"]*)"/.exec(String(match[2]))?.[1],
    back: /name="volta" value="([^"]*)"/.exec(String(match[2]))?.[1],
    fields: Object.fromEntries(
      [...String(match[2]).matchAll(/ name="(obra|valor|data|descricao|combinado|pagamento)" value="([^"]*)"/g)].map(
        (field) => [
          String(field[1]),
          String(field[2]).replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => String(references[name])),
        ],
      ),
    ),
  }));

/**
 * What a walk saw: every page by its address, every address written, with the records it was written from, and how
 * each correction sent was taken: the state it left its proposal in, or the status it was refused with.
 */
type Seen = {
  readonly pages: Map<string, string>;
  readonly written: { address: string; records: Records }[];
  readonly corrected: string[];
};

/**
 * Every page reachable from `starts` by following links, as `records` give them, adding to `seen`. An address that
 * differs from one fetched only by its place in the page is the same request, answered by the same page.
 */
async function walk(records: Records, view: View, starts: readonly string[], seen: Seen): Promise<void> {
  const waiting = [...starts];
  const answered = new Map<string, string>();
  for (let address = waiting.shift(); address !== undefined; address = waiting.shift()) {
    if (!seen.pages.has(address)) {
      const asked = String(address.split("#")[0]);
      const body = answered.get(asked) ?? String((await get(records, view, asked)).body);
      answered.set(asked, body);
      seen.pages.set(address, body);
      const addresses = addressesIn(body);
      seen.written.push(...addresses.map((each) => ({ address: each, records })));
      waiting.push(...addresses.filter(followed));
    }
  }
}

/**
 * Every address the application writes for `records`: in every page reachable from Hoje, from the list of what was
 * decided and from the address of every proposal; for every form of A conferir and each of its buttons, in the
 * redirect the decision is answered with and in the page it sends the browser to, or in the page that refuses it
 * (`decideEvery`); for every form that registers an entry of Pessoas, sent with a name and with none, the same; and for
 * every form that says a movement paid a document, the same, and in the money page and the jobs' pages that then say it
 * was paid; and for every form that answers a pair, each of its buttons, the same.
 */
async function everyAddress(texts: Texts): Promise<Seen> {
  const records = recordsHolding(texts);
  const view = viewOf(texts);
  const seen: Seen = { pages: new Map(), written: [], corrected: [] };
  const proposals = records.proposals.map(({ id }) => `/conferir/${codeOf(id)}`);
  await walk(records, view, ["/", "/conferir?tipo=decididas", ...proposals], seen);
  const forms = distinct([...seen.pages.values()].flatMap(postedIn));
  await answerPeopleForms(records, view, texts, forms, seen);
  await answerEveryAsked(records, view, forms, seen);
  for (const { action, movement, back, buttons } of forms.filter((form) => form.action.startsWith("/documentos/"))) {
    for (const answer of back === undefined ? [{}] : buttons.map((acao) => ({ volta: back, acao }))) {
      await pay(records, view, action, { movimento: String(movement), ...answer }, seen);
    }
  }
  await decideEvery(
    records,
    view,
    forms.filter((form) => form.action.startsWith("/conferir/") && !form.action.startsWith("/conferir/pedido/")),
    texts,
    seen,
  );
  return seen;
}

/**
 * `forms` with each form once: a page and the same page for each period it offers carry the same forms, and a form
 * sent twice to the same records, but for the id of its request, is answered the same, with the same addresses.
 */
function distinct(forms: readonly Posted[]): readonly Posted[] {
  return [...new Map(forms.map((form) => [JSON.stringify(form), form])).values()];
}

/**
 * Each button of each of `forms` sent once, as `decide` sends it, a form that corrects an item sent with what it holds,
 * with another job and amount, and with fields that cannot be taken, adding to `seen`.
 */
async function decideEvery(
  records: Records,
  view: View,
  forms: readonly Posted[],
  texts: Texts,
  seen: Seen,
): Promise<void> {
  const sent = new Set<string>();
  const corrections = (fields: Posted["fields"]) => [
    fields,
    { ...fields, obra: texts.otherJob, valor: "490,00" },
    { obra: " ", valor: "quatro", data: "14/13/2026", descricao: "" },
  ];
  for (const { action, version, buttons, movement, fields } of forms) {
    for (const button of buttons.filter((each) => !sent.has(`${action} ${each}`))) {
      sent.add(`${action} ${button}`);
      for (const typed of button === "corrigir" ? corrections(fields) : [{}]) {
        await decide(
          records,
          view,
          { action, version, buttons: [button], movement, back: undefined, fields: typed },
          seen,
        );
      }
    }
  }
}

/**
 * The registration or the rename the form sent to `action` asks with `nome`, and with its button's `acao` when it has
 * one, as the server takes it, and the page its answer sends the browser to, adding to `seen`.
 */
async function register(
  records: Records,
  view: View,
  form: { readonly action: string; readonly acao: string | undefined },
  nome: string,
  seen: Seen,
): Promise<void> {
  const { action, acao } = form;
  const body = new URLSearchParams({
    pedido: `pedido-${seen.written.length}`,
    chave: keys.secret,
    nome,
    ...(acao === undefined ? {} : { acao }),
  });
  const asked = registeringOf(
    { code: action.slice("/pessoas/".length), body: new TextEncoder().encode(String(body)) },
    keys.secret,
    at,
  );
  expect(asked.ok).toBe(true);
  if (!asked.ok) {
    return;
  }
  const asking = asked.value;
  expect(["agree", "settle", "cash"]).not.toContain(asking.action);
  if (asking.action === "agree" || asking.action === "settle" || asking.action === "cash") {
    return;
  }
  const outcome =
    asking.action === "mine"
      ? owned(records, asking)
      : asking.action === "rename"
        ? renamed(records, asking)
        : registered(records, asking);
  const answer =
    asking.action === "mine"
      ? owningAnswer(outcome, view, "")
      : (asking.action === "rename" ? renamingAnswer : registrationAnswer)(outcome, asking, view, "");
  const after = outcome.ok ? outcome.value : records;
  if (answer.location === undefined) {
    seen.written.push(...addressesIn(String(answer.body)).map((address) => ({ address, records: after })));
    return;
  }
  seen.written.push({ address: answer.location, records: after });
  const page = String((await get(after, view, answer.location)).body);
  seen.written.push(...addressesIn(page).map((address) => ({ address, records: after })));
}

/**
 * The agreement the form sent to `action` asks with `fields`, as the server takes it, and the page its answer sends the
 * browser to, what was decided, Hoje, the list of Pessoas and the jobs' pages then, adding to `seen`.
 */
async function agree(
  records: Records,
  view: View,
  action: string,
  fields: Readonly<Record<string, string>>,
  seen: Seen,
): Promise<void> {
  const body = new URLSearchParams({ pedido: `pedido-${seen.written.length}`, chave: keys.secret, acao: "combinar" });
  for (const [name, value] of Object.entries(fields)) {
    body.set(name, value);
  }
  const asked = registeringOf(
    { code: action.slice("/pessoas/".length), body: new TextEncoder().encode(String(body)) },
    keys.secret,
    at,
  );
  expect(asked.ok && asked.value.action).toBe(fields["acao"] === "dinheiro" ? "cash" : "agree");
  if (!asked.ok || (asked.value.action !== "agree" && asked.value.action !== "cash")) {
    return;
  }
  const outcome = agreed(records, asked.value);
  const answer = agreementAnswer(outcome, asked.value, view, "");
  const after = outcome.ok ? outcome.value : records;
  if (answer.location === undefined) {
    seen.written.push(...addressesIn(String(answer.body)).map((address) => ({ address, records: after })));
    return;
  }
  seen.written.push({ address: answer.location, records: after });
  const jobsAfter = jobs(after.ledger).map((job) => `/obras/${codeOf(job)}`);
  const agreements = after.ledger.obligations.map(({ id }) => `/combinados/${codeOf(id)}`);
  for (const address of [
    answer.location,
    "/conferir?tipo=decididas",
    "/",
    "/pessoas",
    "/combinados",
    "/combinados?lado=pagar",
    "/combinados?novo=1",
    ...agreements,
    ...jobsAfter,
  ]) {
    const page = String((await get(after, view, address)).body);
    seen.written.push(...addressesIn(page).map((each) => ({ address: each, records: after })));
    for (const form of postedIn(page).filter(({ buttons }) => buttons[0] === "quitar")) {
      await settle(after, view, form, seen);
    }
  }
}

/**
 * The payment said of an agreement the form `form` asks, as the server takes it, and the pages its answer sends the
 * browser to, what was decided, the decision's page and the jobs' pages then, adding to `seen`.
 */
async function settle(records: Records, view: View, form: Posted, seen: Seen): Promise<void> {
  const body = new URLSearchParams({
    pedido: `pedido-${seen.written.length}`,
    chave: keys.secret,
    acao: "quitar",
    ...form.fields,
  });
  const asked = registeringOf(
    { code: form.action.slice("/pessoas/".length), body: new TextEncoder().encode(String(body)) },
    keys.secret,
    at,
  );
  expect(asked.ok && asked.value.action).toBe("settle");
  if (!asked.ok || asked.value.action !== "settle") {
    return;
  }
  const outcome = settled(records, asked.value);
  const answer = settlementAnswer(outcome, asked.value, view, "");
  const after = outcome.ok ? outcome.value : records;
  expect([answer.status, answer.location?.endsWith("?feito=ligado")]).toEqual([303, true]);
  seen.written.push({ address: String(answer.location), records: after });
  const proposals = after.proposals.map(({ id }) => `/conferir/${codeOf(id)}`);
  const jobsAfter = jobs(after.ledger).map((job) => `/obras/${codeOf(job)}`);
  for (const address of [String(answer.location), "/conferir?tipo=decididas", ...proposals, ...jobsAfter]) {
    const page = String((await get(after, view, address)).body);
    seen.written.push(...addressesIn(page).map((each) => ({ address: each, records: after })));
  }
}

/**
 * The payment, or the answer to a pair, the form sent to `action` asks with `fields`, as the server takes it, and the
 * page its answer sends the browser to, adding to `seen`.
 */
async function pay(
  records: Records,
  view: View,
  action: string,
  fields: Readonly<Record<string, string>>,
  seen: Seen,
): Promise<void> {
  const body = new URLSearchParams({
    pedido: `pedido-${seen.written.length}`,
    chave: keys.secret,
    ...fields,
  });
  const asked = payingOf(
    { hash: String(action.split("#")[0]).slice("/documentos/".length), body: new TextEncoder().encode(String(body)) },
    keys.secret,
    at,
  );
  expect(asked.ok).toBe(true);
  if (!asked.ok) {
    return;
  }
  const outcome = paid(records, asked.value);
  const answer = await paymentAnswer(outcome, asked.value, view);
  const after = outcome.ok ? outcome.value : records;
  if (answer.location === undefined) {
    seen.written.push(...addressesIn(String(answer.body)).map((address) => ({ address, records: after })));
    return;
  }
  seen.written.push({ address: answer.location, records: after });
  const jobsAfter = jobs(after.ledger).map((job) => `/obras/${codeOf(job)}`);
  for (const address of [answer.location, "/dinheiro?periodo=total", ...jobsAfter]) {
    const page = String((await get(after, view, address)).body);
    seen.written.push(...addressesIn(page).map((each) => ({ address: each, records: after })));
  }
}

/** Each button of each of `forms` that answers a reimbursement asked sent once, as `answerAsked` sends it. */
async function answerEveryAsked(records: Records, view: View, forms: readonly Posted[], seen: Seen): Promise<void> {
  for (const { action, buttons } of forms.filter((form) => form.action.startsWith("/conferir/pedido/"))) {
    for (const acao of buttons) {
      await answerAsked(records, view, action, acao, seen);
    }
  }
}

/**
 * The answer `acao` to the reimbursement asked the form sent to `action` answers, as the server takes it, and the pages
 * its answer sends the browser to, what was decided and the decision's page then, adding to `seen`.
 */
async function answerAsked(records: Records, view: View, action: string, acao: string, seen: Seen): Promise<void> {
  const body = new URLSearchParams({ pedido: `pedido-${seen.written.length}`, chave: keys.secret, acao });
  const asked = reimbursingOf(
    { code: action.slice("/conferir/pedido/".length), body: new TextEncoder().encode(String(body)) },
    keys.secret,
    at,
  );
  expect(asked.ok).toBe(true);
  if (!asked.ok) {
    return;
  }
  const outcome = reimbursed(records, asked.value);
  const answer = reimbursingAnswer(outcome, asked.value, view);
  const after = outcome.ok ? outcome.value : records;
  expect(answer.status).toBe(303);
  seen.written.push({ address: String(answer.location), records: after });
  const proposals = after.proposals.map(({ id }) => `/conferir/${codeOf(id)}`);
  for (const address of [
    String(answer.location),
    "/conferir?tipo=decididas",
    ...proposals,
    `/documentos/${contents.gravel}`,
  ]) {
    const page = String((await get(after, view, address)).body);
    seen.written.push(...addressesIn(page).map((each) => ({ address: each, records: after })));
  }
}

/** The decision a form sends, as the server takes it, and the page its answer sends the browser to, adding to `seen`. */
async function decide(records: Records, view: View, form: Posted, seen: Seen): Promise<void> {
  const [path = "", query = ""] = form.action.split(/(?=\?)/);
  const body = new URLSearchParams({
    acao: String(form.buttons[0]),
    versao: form.version,
    pedido: `pedido-${seen.written.length}`,
    chave: keys.secret,
    ...form.fields,
  });
  const asked = askedOf(
    { code: path.slice("/conferir/".length), query, body: new TextEncoder().encode(String(body)) },
    keys.secret,
    at,
  );
  expect(asked.ok).toBe(true);
  if (!asked.ok) {
    return;
  }
  const outcome = decided(records, asked.value);
  const answer: Response = decisionAnswer(outcome, asked.value, view);
  const after = outcome.ok ? outcome.value : records;
  if (asked.value.action === "correct") {
    const code = path.slice("/conferir/".length);
    const state = after.proposals.find(({ id }) => codeOf(id) === code)?.state;
    seen.corrected.push(outcome.ok ? String(state) : String(answer.status));
  }
  if (answer.location === undefined) {
    seen.written.push(...addressesIn(String(answer.body)).map((address) => ({ address, records: after })));
    return;
  }
  seen.written.push({ address: answer.location, records: after });
  const page = String((await get(after, view, answer.location)).body);
  seen.written.push(...addressesIn(page).map((address) => ({ address, records: after })));
}

const hex32 = "[0-9a-f]{32}";
const day = "[0-9]{4}-[0-9]{2}-[0-9]{2}";

/** The paths the application writes: the fixed ones, and one of each list followed by a code, or a document's hash. */
const paths = [
  "/",
  "/conferir",
  "/conferir/exatos",
  "/pessoas",
  "/combinados",
  "/obras",
  "/dinheiro",
  "/documentos",
  "/fontes",
  "/perfil",
  "/buscar",
  "/pergunta",
  "/agenda",
  `/conferir/${hex32}`,
  `/conferir/par/${hex32}`,
  `/conferir/pedido/${hex32}`,
  `/conferir/aviso/${hex32}`,
  `/pessoas/${hex32}`,
  `/combinados/${hex32}`,
  `/extrato/${hex32}`,
  `/obras/${hex32}`,
  "/documentos/[0-9a-f]{64}(?:#no-banco)?",
  "/arquivos/[0-9a-f]{64}",
];

/** The names and values of a query the application defines. */
const parameters = [
  "forma=(?:single|staged|pool|recurring|tab|pack)",
  "novo=1",
  "lado=(?:pagar|receber)",
  "tipo=(?:itens|pagamentos|pedidos|pessoas|religar|outras|decididas)",
  `feito=(?:${hex32}|registrada|nome|combinado|ligado|dinheiro|sou-eu)`,
  "mostrar=(?:registradas|conversa|documentos|banco|saldo)",
  "periodo=(?:dia|semana|15dias|mes|total|outro)",
  `dia=${day}`,
  `de=${day}`,
  `ate=${day}`,
  "filtro=(?:tudo|sem-explicacao|sugeridos|entradas|saidas|suas-contas|cartao)",
].join("|");

const shape = new RegExp(
  `^(?:#conteudo|/estilo\\.css|/documentos/[0-9a-f]{64}\\?feito=pago#no-banco|/perfil\\?feito=salvo|(?:${paths.join("|")})(?:\\?(?:${parameters})(?:&(?:${parameters}))*)?)$`,
);

/** The codes `records` give: of each proposal's id, of each entry's key, each agreement's id and each job's name. */
function codesOf(records: Records, texts: Texts) {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  return {
    conferir: records.proposals.map(({ id }) => codeOf(id)),
    pessoas: everyone(records.people, appearances).map((entry) => codeOf(keyOf(entry))),
    extrato: records.people.map(({ id }) => codeOf(`p:${id}`)),
    combinados: records.ledger.obligations.map(({ id }) => codeOf(id)),
    obras: [texts.job, texts.otherJob].map(codeOf),
  };
}

/** Every text of `texts` and of the records that no address may hold: names, job names, identifiers and ids. */
const secretsOf = (texts: Texts): readonly string[] => [
  ...Object.values(texts),
  ...[texts.personName, texts.otherPersonName, texts.partyName, texts.counterparty, texts.shop].flatMap((text) =>
    name(text).map(({ value }) => value),
  ),
  personTax,
  otherTax,
];

/** Text that is not blank, often full of what an address gives a meaning to, and of what it cannot hold as it is. */
const someText = fc
  .oneof(
    fc.string({
      unit: fc.constantFrom("/", "?", "#", "%", '"', "'", " ", "&", "=", "<", ".", "-", "a", "7", "Z", "ç", "Ü", "😀"),
      minLength: 1,
      maxLength: 24,
    }),
    fc.string({ unit: "binary", minLength: 1, maxLength: 24 }),
  )
  .filter((text) => text.trim() !== "");

const someTexts: fc.Arbitrary<Texts> = fc
  .record({
    business: someText,
    job: someText,
    otherJob: someText,
    supplierName: someText,
    description: someText,
    personId: someText,
    personName: someText,
    otherPersonId: someText,
    otherPersonName: someText,
    sender: someText,
    senderName: someText,
    stranger: someText,
    counterparty: someText,
    shop: someText,
    partyName: someText,
    newPersonProposalId: someText,
    newPersonId: someText,
    newPersonName: someText,
    addedId: someText,
    rejectedId: someText,
    otherProposalId: someText,
  })
  .filter((texts) => new Set(Object.values(texts)).size === Object.values(texts).length);

/** Texts as they may be, but for a job and the id of a proposal, which hold what an address gives a meaning to. */
const plainTexts = (): Texts => ({
  business: "Empreiteiro Inventado",
  job: "Obra & Cia / 2 ?#%",
  otherJob: "Reforma da cozinha",
  supplierName: "Depósito Exemplo Ltda",
  description: "Brita 2 m³",
  personId: "person:marina",
  personName: "Marina Lopes",
  otherPersonId: "person:matriz",
  otherPersonName: "Depósito Matriz",
  sender: "5500000000001@s.whatsapp.net",
  senderName: "Marina",
  stranger: "5500000000777@s.whatsapp.net",
  counterparty: "Cliente Inventado",
  shop: "Mercado & Cia / 3 ?#%",
  partyName: "Depósito Exemplo",
  newPersonProposalId: 'who-is-who:"nova"/?#',
  newPersonId: "person:nova",
  newPersonName: "Pessoa Nova",
  addedId: "who-is-who:dada",
  rejectedId: "who-is-who:recusada",
  otherProposalId: "outra",
});

/**
 * Checks every address `seen` holds against the shapes, the codes its records give, and the texts it may not hold. An
 * address is checked once against the shapes and the texts, which depend on it alone, and once against the codes of each
 * of the records it was written from, worked out once for each of them: a walk writes the same few hundred addresses
 * thousands of times, from a few dozen records.
 */
function check(seen: Seen, texts: Texts): void {
  const secrets = secretsOf(texts).filter((text) => text.length >= 6);
  const shaped = new Set<string>();
  const checked = new Map<Records, { readonly codes: ReturnType<typeof codesOf>; readonly addresses: Set<string> }>();
  for (const { address, records } of seen.written) {
    if (!shaped.has(address)) {
      shaped.add(address);
      expect(address).toMatch(shape);
      const held = secrets.filter((secret) => address.includes(secret) || address.includes(encodeURIComponent(secret)));
      expect([address, held]).toEqual([address, []]);
    }
    const known = checked.get(records) ?? { codes: codesOf(records, texts), addresses: new Set<string>() };
    checked.set(records, known);
    if (known.addresses.has(address)) {
      continue;
    }
    known.addresses.add(address);
    const { codes } = known;
    const [, list, code] = /^\/(conferir|pessoas|extrato|combinados|obras)\/([0-9a-f]{32})/.exec(address) ?? [];
    if (list !== undefined) {
      expect([address, codes[list as keyof typeof codes]]).toEqual([address, expect.arrayContaining([code])]);
    }
    const asked = /^\/conferir\/pedido\/([0-9a-f]{32})/.exec(address)?.[1];
    if (asked !== undefined) {
      expect([address, reimbursementsOf(records).map(reimbursementCode)]).toEqual([
        address,
        expect.arrayContaining([asked]),
      ]);
    }
    const pair = /^\/conferir\/par\/([0-9a-f]{32})/.exec(address)?.[1];
    if (pair !== undefined) {
      expect([address, pairsOf(records).map(pairCode)]).toEqual([address, expect.arrayContaining([pair])]);
    }
    const done = /feito=([0-9a-f]{32})/.exec(address)?.[1];
    if (done !== undefined) {
      expect([address, codes.conferir]).toEqual([address, expect.arrayContaining([done])]);
    }
  }
}

describe("accept-addresses-hold-no-names: every address the application writes is of a fixed shape and holds no name", () => {
  it(
    "writes, for invented records, links to every list, entry, job, proposal and document, and redirects after every decision",
    async () => {
      const seen = await everyAddress(plainTexts());
      const quoteItem = `item-proposal:${contents.quote}`;
      const sandItem = `item-proposal:${contents.sand}`;
      const addresses = seen.written.map(({ address }) => address);
      const lists = ["extrato", "combinados", "conferir", "pessoas", "obras", "documentos"];

      for (const list of lists) {
        expect([list, addresses.some((address) => address.startsWith(`/${list}/`))]).toEqual([list, true]);
      }
      expect(addresses).toEqual(
        expect.arrayContaining([
          `/obras/${codeOf("Obra & Cia / 2 ?#%")}`,
          `/obras/${codeOf("Reforma da cozinha")}`,
          `/conferir/${codeOf(quoteItem)}?tipo=itens`,
          `/conferir/${codeOf('who-is-who:"nova"/?#')}?feito=${codeOf(quoteItem)}`,
          `/conferir/${codeOf(sandItem)}?tipo=decididas`,
          `/conferir/${codeOf(sandItem)}?feito=${codeOf(sandItem)}`,
          `/conferir/${codeOf("who-is-who:recusada")}?feito=${codeOf("who-is-who:recusada")}`,
          `/pessoas/${codeOf("p:person:marina")}`,
          `/pessoas/${codeOf('n:{"kind":"name","value":"cliente inventado"}')}?periodo=semana`,
          `/documentos/${contents.gravel}#no-banco`,
          `/pessoas/${codeOf('p:person:{"kind":"name","value":"mercado cia 3"}')}?feito=registrada`,
          `/pessoas/${codeOf("p:person:marina")}?feito=nome`,
          `/pessoas/${codeOf("p:person:marina")}?feito=dinheiro`,
          "/pessoas?feito=sou-eu",
          "/pessoas?mostrar=saldo",
          `/documentos/${contents.gravel}?feito=pago#no-banco`,
          `/conferir/par/${codeOf(JSON.stringify([contents.late, "saldo", "t-5"]))}`,
        ]),
      );
      expect(
        addresses.filter((address) => /^\/conferir\?tipo=pagamentos&feito=[0-9a-f]{32}$/.test(address)),
      ).not.toHaveLength(0);
      expect(addresses).toContain(`/conferir/pedido/${codeOf(`item:${contents.gravel}`)}`);
      expect(
        addresses.filter((address) => /^\/conferir\?tipo=pedidos&feito=[0-9a-f]{32}$/.test(address)),
      ).not.toHaveLength(0);
      // The quote's item is confirmed with what it holds and corrected; the gravel's, whose item is already recorded, is
      // refused by the engine; and fields that cannot be taken are refused as such for both.
      expect(new Set(seen.corrected)).toEqual(new Set(["confirmed", "corrected", "409", "422"]));
      expect(seen.pages.get("/dinheiro?periodo=total")).toContain(
        `Parece com: <a href="/documentos/${contents.gravel}#no-banco">`,
      );
      expect(
        [...seen.pages].filter(
          ([address, page]) => address.startsWith("/pessoas/") && page.includes("Parece com: <a href="),
        ).length,
      ).toBeGreaterThan(0);
      expect(addresses.filter((address) => address.includes("feito=")).length).toBeGreaterThan(5);
      expect(addresses.filter((address) => address.startsWith("/obras/")).length).toBeGreaterThan(5);
      check(seen, plainTexts());
    },
    walkTimeout,
  );

  it("writes on Perfil do negócio, and after saving it, only the fixed shapes, the same whatever the word kept", async () => {
    const records = {
      ...recordsHolding(plainTexts()),
      profile: { work: { singular: "aula", plural: "aulas", gender: "f" } },
    } as const;
    const view = viewOf(plainTexts());
    const page = String((await get(records, view, "/perfil")).body);
    const written = [
      ...addressesIn(page),
      String(profilingAnswer(saved(records, { ok: true, value: defaultWorkWord }), view).location),
    ];

    expect(written).toContain("/perfil");
    expect(written).toContain("/perfil?feito=salvo");
    for (const address of written) {
      expect(address).toMatch(shape);
    }
  });

  // Five worlds a run: each walks every page, some ninety, and sends every form with each of its buttons, rendering well
  // over a hundred pages. The forms that say a movement paid a document are there when the shop's text has a name in it,
  // as in about seven worlds of ten, so nearly every run sends them too; the walk above covers every page and form with
  // texts full of what an address gives a meaning to.
  it("writes in a link, a form's action and a redirect only the fixed shapes, each code the one of what it names, and no name, job, identifier or id, for any texts", async () => {
    await fc.assert(
      fc.asyncProperty(someTexts, async (texts) => {
        check(await everyAddress(texts), texts);
      }),
      { numRuns: 5 },
    );
  }, 120_000);
});

describe("accept-addresses-hold-no-names: an address that is no code of what there is answers the page not found", () => {
  it("answers the old address of each kind, and a code of the right shape that is nobody's, with the page not found", async () => {
    const texts = plainTexts();
    const records = recordsHolding(texts);
    const view = viewOf(texts);
    const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
    const entryKeys = everyone(records.people, appearances).map(keyOf);
    const old = [
      ...records.proposals.map(({ id }) => `/conferir/${encodeURIComponent(id)}`),
      ...entryKeys.map((key) => `/pessoas/${encodeURIComponent(key)}`),
      ...[texts.job, texts.otherJob].map((job) => `/obras/${encodeURIComponent(job)}`),
    ];
    const nobodys = ["/conferir", "/conferir/par", "/conferir/pedido", "/conferir/aviso", "/pessoas", "/obras"].map(
      (list) => `${list}/${codeOf("ninguém")}`,
    );

    expect(entryKeys.length).toBeGreaterThan(4);
    for (const address of [...old, ...nobodys]) {
      const answer = await get(records, view, address);

      expect([address, answer.status]).toEqual([address, 404]);
      expect(String(answer.body)).toContain("<title>Página não encontrada · Work Ledger</title>");
    }
    expect(pairsOf(records)).toHaveLength(1);
    expect(reimbursementsOf(records)).toHaveLength(1);
    for (const address of [
      ...reimbursementsOf(records).map((asked) => `/conferir/pedido/${reimbursementCode(asked)}`),
      ...pairsOf(records).map((pair) => `/conferir/par/${pairCode(pair)}`),
      ...records.proposals.map(({ id }) => `/conferir/${codeOf(id)}`),
      ...entryKeys.map((key) => `/pessoas/${codeOf(key)}`),
      ...[texts.job, texts.otherJob].map((job) => `/obras/${codeOf(job)}`),
    ]) {
      expect([address, (await get(records, view, address)).status]).toEqual([address, 200]);
    }
  });

  it("answers a decision sent to a proposal's old address, or to a code that is nobody's, with the page not found, deciding nothing", () => {
    const texts = plainTexts();
    const records = recordsHolding(texts);
    const body = new TextEncoder().encode(`acao=recusar&versao=1&pedido=p&chave=${keys.secret}`);
    const id = texts.newPersonProposalId;
    for (const code of [encodeURIComponent(id), id, codeOf("ninguém")]) {
      const asked = askedOf({ code, query: "", body }, keys.secret, at);
      const outcome = asked.ok ? decided(records, asked.value) : undefined;

      expect(outcome).toMatchObject({ ok: false, refusal: { reason: "unknown", records } });
      expect(asked.ok && outcome && decisionAnswer(outcome, asked.value, viewOf(texts))).toMatchObject({
        status: 404,
      });
    }
  });
});

/** Exercise every action on a person, including optional cash entries. */
async function answerPeopleForms(
  records: Records,
  view: View,
  texts: Texts,
  forms: readonly Posted[],
  seen: Seen,
): Promise<void> {
  for (const { action, buttons } of forms.filter((form) => form.action.startsWith("/pessoas/"))) {
    if (buttons[0] === "dinheiro") {
      await agree(
        records,
        view,
        action,
        { acao: "dinheiro", quem: "voce", valor: "42,00", obra: texts.job, data: "2026-01-09", combinado: "" },
        seen,
      );
      continue;
    }
    if (buttons[0] === "combinar") {
      for (const fields of [
        { quem: "pessoa", valor: "5.000,00", obra: texts.job },
        { quem: "voce", valor: "1,00", obra: texts.otherJob },
        { valor: "quatro", obra: " " },
      ]) {
        await agree(records, view, action, fields, seen);
      }
      continue;
    }
    for (const nome of [texts.newPersonName, ""]) {
      await register(records, view, { action, acao: buttons[0] }, nome, seen);
    }
  }
}
