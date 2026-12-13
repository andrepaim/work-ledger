import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import { defaultWorkWord, type WorkWord } from "../../src/core/profile.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { agreed, agreementAnswer } from "../../src/web/agreeing.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { registeringOf } from "../../src/web/registration.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { hashOf } from "../core/conversation-support.ts";
import { wellFormedWorkWord } from "../core/profile-support.ts";
import {
  booksOf,
  cementItem,
  contractor,
  files,
  gravelItem,
  messages,
  photo,
  sandItem,
} from "../core/reimbursement-support.ts";
import { ledgerOf, owed } from "../core/support.ts";
import { codeOf, holding, itemProposal, keys, proposedItem, walkTimeout } from "./support.ts";

// Every screen that names a piece of work names it by the word the profile keeps, over invented records that reach
// each such sentence: the list of jobs, empty and not, a job's page with receipts and one waiting, and one with none
// and two waiting; an item's question with its correction, refused for its job too; an item corrected to another job
// and the line that says it was just decided; an agreement undone, an amount agreed in the chat undone after a yes and
// after a no, and a proposal of no screen of its own; a reimbursement asked; a document's item; and a person's
// agreement, refused for its job. Every name, amount, id and word here is invented.

const at = "2026-12-11T13:00:00.000Z";
const view: View = { business: undefined, file: holding({}), today: "2026-10-21", keys };

/** The cement's item, as proposed for the kitchen and as corrected to the bathroom. */
const cementProposed = () => cementItem();
const cementCorrected = () => cementItem({ job: "banheiro" });

/** The proposal of the cement's item, corrected to the bathroom. */
const corrected = (): Proposal => ({
  ...itemProposal(cementProposed(), "corrected"),
  version: 2,
  decisions: [
    {
      id: "corrigida",
      proposal: itemProposal(cementProposed()).id,
      expectedVersion: 1,
      author: "owner",
      at,
      action: "correct",
      changes: [{ kind: "record-item", item: cementCorrected() }],
    },
  ],
});

/** An obligation between the business and the contractor, waiting as the proposal `id`, decided as `decisions` say. */
const obligationProposal = (id: string, job: string, decisions: Proposal["decisions"]): Proposal => ({
  id,
  state: "suggested",
  version: decisions.length + 1,
  changes: [
    {
      kind: "record-obligation",
      obligation: owed(id, 6000, { debtor: ownSide, creditor: contractor.id, job, purpose: { kind: "service" } }),
    },
  ],
  decisions,
});

/** A decision on the proposal `id`, the `number`th, by the owner. */
const decision = (id: string, number: number, action: "confirm" | "reject" | "undo") => ({
  id: `d-${number}`,
  proposal: id,
  expectedVersion: number,
  author: "owner",
  at,
  action,
});

const waitingFor = (job: string, byte: number) => itemProposal(proposedItem(hashOf(byte), { job }));

/** The records, the profile keeping `work`. */
function recordsOf(work: WorkWord): Records {
  const cement = photo("m-6", "2026-10-21T12:00:00Z", "Nota do cimento");
  const books = booksOf({
    kept: [...Object.values(messages()), cement],
    items: [gravelItem(), sandItem(), cementCorrected()],
  });
  return {
    ...emptyRecords,
    ...books,
    ledger: ledgerOf([], [owed("stage", 10, { job: "garagem" })], [], books.ledger.items),
    proposals: [
      waitingFor("cozinha", 0xd1),
      waitingFor("garagem", 0xd2),
      waitingFor("garagem", 0xd3),
      corrected(),
      obligationProposal("agreed:a1", "varanda", [
        decision("agreed:a1", 1, "confirm"),
        decision("agreed:a1", 2, "undo"),
      ]),
      obligationProposal("settled-amount:s1", "quintal", [
        decision("settled-amount:s1", 1, "confirm"),
        decision("settled-amount:s1", 2, "undo"),
      ]),
      obligationProposal("settled-amount:s2", "", [
        decision("settled-amount:s2", 1, "reject"),
        decision("settled-amount:s2", 2, "undo"),
      ]),
      {
        id: "sem-tela",
        state: "suggested",
        version: 1,
        changes: [
          { kind: "record-item", item: proposedItem(hashOf(0xd4), { job: "varanda" }) },
          { kind: "assign-job", payment: "pagamento", job: "varanda" },
        ],
        decisions: [],
      },
    ],
    profile: { work },
  };
}

/** The body of the page at `address` of `records`, checked to answer `status`. */
async function pageAt(address: string, records: Records, status = 200): Promise<string> {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  const answer = await respond(records, view, { method: "GET", path, query });
  expect([address, answer.status]).toEqual([address, status]);
  return String(answer.body);
}

const form = (fields: Readonly<Record<string, string>>) =>
  new TextEncoder().encode(new URLSearchParams(fields).toString());

/** The page answering the correction of the waiting kitchen item with a blank job, refused for it. */
function correctionRefused(records: Records): string {
  const code = codeOf(waitingFor("cozinha", 0xd1).id);
  const body = form({
    acao: "corrigir",
    versao: "1",
    pedido: "pedido-1",
    chave: keys.secret,
    obra: " ",
    valor: "480,00",
    data: "2026-01-14",
    descricao: "Brita",
  });
  const asked = askedOf({ code, query: "", body }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the correction's form was refused");
  }
  const answer = decisionAnswer(decided(records, asked.value), asked.value, view);
  expect(answer.status).toBe(422);
  return String(answer.body);
}

/** The page answering an agreement with the contractor with a blank job, refused for it. */
function agreementRefused(records: Records): string {
  const body = form({
    acao: "combinar",
    pedido: "pedido-2",
    chave: keys.secret,
    quem: "pessoa",
    valor: "10,00",
    obra: "",
  });
  const asked = registeringOf({ code: codeOf(`p:${contractor.id}`), body }, keys.secret, at);
  if (!asked.ok || asked.value.action !== "agree") {
    throw new Error("the agreement's form was refused");
  }
  const answer = agreementAnswer(agreed(records, asked.value), asked.value, view, "");
  expect(answer.status).toBe(422);
  return String(answer.body);
}

/** Every page that names a piece of work, of the records keeping `work`. */
async function pagesOf(work: WorkWord): Promise<readonly string[]> {
  const records = recordsOf(work);
  const addresses = [
    "/obras",
    ...["cozinha", "garagem", "banheiro"].map((job) => `/obras/${codeOf(job)}`),
    ...[
      waitingFor("cozinha", 0xd1).id,
      corrected().id,
      "agreed:a1",
      "settled-amount:s1",
      "settled-amount:s2",
      "sem-tela",
    ].map((id) => `/conferir/${codeOf(id)}`),
    `/conferir?feito=${codeOf(corrected().id)}`,
    `/conferir/pedido/${codeOf(gravelItem().id)}`,
    `/documentos/${files.cement}`,
    `/pessoas/${codeOf(`p:${contractor.id}`)}`,
  ];
  const pages = await Promise.all(addresses.map((address) => pageAt(address, records)));
  const empty = await pageAt("/obras", { ...emptyRecords, profile: { work } });
  return [...pages, empty, correctionRefused(records), agreementRefused(records)];
}

/** The text of a page as it reads, without its tags, its references to characters read back, its spaces made one. */
const textOf = (page: string) =>
  page
    .replace(/<[^>]*>/g, " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ");

/** The words before a piece of work in each sentence, as Portuguese agrees them with a feminine and a masculine word. */
const articles = {
  f: { the: "a", in: "na", ofThis: "desta", inThis: "nesta", one: "uma", none: "nenhuma", thisOne: "esta" },
  m: { the: "o", in: "no", ofThis: "deste", inThis: "neste", one: "um", none: "nenhum", thisOne: "este" },
} as const;

const upper = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** The sentences the pages must say of `work`, each written here as Portuguese says it. */
function sentencesOf(work: WorkWord): readonly string[] {
  const { singular: one, plural: many } = work;
  const a = articles[work.gender];
  return [
    `${upper(many)} `,
    `${upper(a.none)} ${one} ainda.`,
    `Nenhum recibo registrado ${a.inThis} ${one} ainda.`,
    `O que os recibos confirmados mostram que foi comprado para ${a.thisOne} ${one}.`,
    `1 recibo lido ${a.ofThis} ${one} espera sua decisão.`,
    `2 recibos lidos ${a.ofThis} ${one} esperam sua decisão.`,
    ` ${upper(one)} `,
    `Diga ${a.the} ${one}.`,
    `${upper(one)}: cozinha → banheiro`,
    `Ver ${a.in} ${one}`,
    `A pagar ${a.in} ${one} varanda`,
    `A pagar ${a.in} ${one} quintal`,
    `sem quem paga nem ${one}.`,
    `Sem dizer quem paga e ${a.the} ${one}, ele não pode ser registrado daqui`,
    `Registrar um item comprado para ${a.one} ${one}`,
    `Ligar um pagamento a ${a.one} ${one}`,
  ];
}

/** The word made one the invented records hold nowhere else: `zq` before each of its words. */
const unheard = (word: WorkWord): WorkWord => ({ ...word, singular: `zq${word.singular}`, plural: `zq${word.plural}` });

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("accept-screens-use-work-word: every screen names a piece of work by the word the profile keeps", () => {
  it(
    "says, with the default, every sentence as before",
    async () => {
      const text = (await pagesOf(defaultWorkWord)).map(textOf).join("\n");

      for (const sentence of [
        "Obras ",
        "Nenhuma obra ainda.",
        "Nenhum recibo registrado nesta obra ainda.",
        "O que os recibos confirmados mostram que foi comprado para esta obra.",
        "1 recibo lido desta obra espera sua decisão.",
        "2 recibos lidos desta obra esperam sua decisão.",
        " Obra ",
        "Diga a obra.",
        "Obra: cozinha → banheiro",
        "Ver na obra",
        "A pagar na obra varanda",
        "A pagar na obra quintal",
        "sem quem paga nem obra.",
        "Sem dizer quem paga e a obra, ele não pode ser registrado daqui",
        "Registrar um item comprado para uma obra",
        "Ligar um pagamento a uma obra",
      ]) {
        expect([sentence, text.includes(sentence)]).toEqual([sentence, true]);
      }
    },
    walkTimeout,
  );

  // Each word drawn is said with both genders, so that every run has each; each of them renders seventeen pages.
  it(
    "says, for any word of either gender, each sentence with it and its articles agreeing, and nothing of obra",
    async () => {
      await fc.assert(
        fc.asyncProperty(wellFormedWorkWord().map(unheard), async (drawn) => {
          for (const gender of ["f", "m"] as const) {
            const work = { ...drawn, gender };
            const pages = await pagesOf(work);
            const text = pages.map(textOf).join("\n");
            for (const sentence of sentencesOf(work)) {
              expect([sentence, text.includes(sentence)]).toEqual([sentence, true]);
            }
            expect(text).not.toMatch(/obra/i);
            const wrong = Object.values(articles[work.gender === "f" ? "m" : "f"]);
            const before = new RegExp(
              `(?:^|[^\\p{L}])(?:${wrong.join("|")}) ${escaped(work.singular)}(?:[^\\p{L}]|$)`,
              "iu",
            );
            expect(text).not.toMatch(before);
            for (const page of pages) {
              expect(page).toContain(`${upper(work.plural)}</a></li>`);
            }
          }
        }),
        { numRuns: 4 },
      );
    },
    walkTimeout,
  );

  it("keeps every address as it is, whatever the word", async () => {
    const addressesOf = async (work: WorkWord) =>
      (await pagesOf(work)).map((page) => [...page.matchAll(/ (?:href|action)="([^"]*)"/g)].map((match) => match[1]));

    expect(await addressesOf({ singular: "encomenda", plural: "encomendas", gender: "f" })).toEqual(
      await addressesOf(defaultWorkWord),
    );
  });
});
