import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Message } from "../../src/core/conversation.ts";
import { centavos } from "../../src/core/money.ts";
import { nameKey } from "../../src/core/people.ts";
import type { Change, Proposal } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { fetchedFile } from "../core/conversation-support.ts";
import { absent, failedFile, readFile } from "../core/reading-support.ts";
import { ledgerOf } from "../core/support.ts";
import { bankOf, invented, recordsWith } from "./money-support.ts";
import {
  codeOf,
  contents,
  forwarded,
  gravel,
  holding,
  itemProposal,
  kept,
  keys,
  png,
  proposedItem,
  readingOf,
  recordsOf,
  sand,
} from "./support.ts";

// Whatever a reading, a message or a proposal holds was written by the model or by a stranger in a chat. Every text
// here is invented, and some of it is markup on purpose.

/** Text as a page must show it: each character that markup gives a meaning to, written as its reference. */
const asText = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/** Every text a page of the documents shows from the records, by where it comes from. */
type Texts = {
  readonly kindExcerpt: string;
  readonly totalExcerpt: string;
  readonly dateExcerpt: string;
  readonly receiverName: string;
  readonly receiverNameExcerpt: string;
  readonly receiverTaxNumberExcerpt: string;
  readonly payerName: string;
  readonly payerNameExcerpt: string;
  readonly payerTaxNumberExcerpt: string;
  readonly lineDescription: string;
  readonly lineExcerpt: string;
  readonly remark: string;
  readonly senderName: string;
  /** The id of the sender known only by number, which no page shows. */
  readonly sender: string;
  readonly text: string;
  readonly caption: string;
  readonly model: string;
  readonly field: string;
  readonly job: string;
  readonly description: string;
  readonly supplierName: string;
  readonly supplierTaxNumber: string;
  readonly personName: string;
  /** The id of a person not recorded, which no page shows. */
  readonly personId: string;
  readonly identifier: string;
};

/**
 * Records whose texts are `texts`: the gravel's photo, read and proposed, sent by a named sender with words and
 * forwarded by one known only by number, shown as one with no name, with a caption; and the sand's photo, whose reading failed at a field. Who is
 * who asks whether the receiver and the one known by number are a new person, whether someone recorded is the receiver,
 * and whether someone not recorded holds a name and a number no record carries: those begin with `<`, which no key of a
 * name holds, and the tax numbers read are digits, so what each question carries is the same whatever the texts.
 */
function recordsHolding(texts: Texts): Records {
  const said = <const Value>(value: Value, excerpt: string) => ({ state: "read", value, excerpt }) as const;
  const reading = readingOf({
    kind: said("receipt", texts.kindExcerpt),
    total: said(48000, texts.totalExcerpt),
    date: said("2026-01-14", texts.dateExcerpt),
    receiver: {
      name: said(texts.receiverName, texts.receiverNameExcerpt),
      taxNumber: said("00000000000", texts.receiverTaxNumberExcerpt),
    },
    payer: {
      name: said(texts.payerName, texts.payerNameExcerpt),
      taxNumber: said("00000000000000", texts.payerTaxNumberExcerpt),
    },
    items: [{ description: texts.lineDescription, amount: 48000, excerpt: texts.lineExcerpt }],
    remarks: [texts.remark],
  });
  const named: Message = { ...gravel, senderName: texts.senderName, text: texts.text };
  const numbered: Message = {
    ...forwarded,
    senderName: undefined,
    sender: texts.sender,
    text: undefined,
    attachment: { kind: "image", mimeType: "image/png", fileName: undefined, caption: texts.caption, onMachine: true },
  };
  const item = proposedItem(contents.gravel, {
    job: texts.job,
    description: texts.description,
    supplierName: texts.supplierName,
    supplierTaxNumber: texts.supplierTaxNumber,
  });
  const records = recordsOf({
    observations: [kept(named), kept(numbered), kept(sand)],
    attachments: [
      fetchedFile(named, contents.gravel),
      fetchedFile(numbered, contents.gravel),
      fetchedFile(sand, contents.sand),
    ],
    readings: [
      readFile(contents.gravel, reading, { model: texts.model }),
      { ...failedFile(contents.sand, "answer-of-another-shape", texts.field), model: texts.model },
    ],
    proposals: [itemProposal(item)],
  });
  const odd = [name(`<${texts.identifier}`), { kind: "tax-number", value: `<${texts.identifier}` } as const];
  const receiverTax = { kind: "tax-number", value: "00000000000" } as const;
  const numberedSender = { kind: "chat-sender", source: "wacli", value: texts.sender } as const;
  return {
    ...records,
    people: [{ id: "person:recorded", name: texts.personName, identifiers: [name("ninguem")] }],
    proposals: [
      ...records.proposals,
      proposalOf("who-is-who:new", [
        {
          kind: "record-person",
          person: { id: "x", name: texts.personName, identifiers: [receiverTax, numberedSender] },
        },
      ]),
      proposalOf("who-is-who:recorded", [
        { kind: "add-identifier", person: "person:recorded", identifier: receiverTax },
      ]),
      proposalOf(
        "who-is-who:unrecorded",
        odd.map((identifier) => ({ kind: "add-identifier", person: texts.personId, identifier }) as const),
      ),
    ],
  };
}

const name = (value: string) => ({ kind: "name", value }) as const;

/** A proposal under `id` that waits, holding `changes`. */
const proposalOf = (id: string, changes: readonly Change[]): Proposal => ({
  id,
  state: "suggested",
  version: 1,
  changes,
  decisions: [],
});

/** The pages of A conferir the records of `recordsHolding` give: the queue, the gravel's item first, and who is who. */
const reviewPaths = [
  "/conferir",
  ...["new", "recorded", "unrecorded"].map((id) => `/conferir/${codeOf(`who-is-who:${id}`)}`),
];

/** The list of documents, the page of each of the two, and the pages of A conferir, as served for `records`. */
async function pagesOf(records: Records): Promise<readonly string[]> {
  const file = holding({ [contents.gravel]: png });
  const paths = ["/documentos", `/documentos/${contents.gravel}`, `/documentos/${contents.sand}`, ...reviewPaths];
  const answers = await Promise.all(
    paths.map((path) =>
      respond(records, { business: undefined, file, today: "2026-01-10", keys }, { method: "GET", path, query: "" }),
    ),
  );
  return answers.map(({ body }) => String(body));
}

const tagsOf = (page: string) => page.match(/<[^>]*>/g);

/** The address of the contractor's page under Pessoas: the code of the key of their entry. */
const contractorPath = `/pessoas/${codeOf('n:{"kind":"chat-sender","source":"wacli","value":"5500000000001@s.whatsapp.net"}')}`;

/** Text that is not blank and at most `longest` long, often full of the characters markup gives a meaning to. */
const someText = (longest: number) =>
  fc
    .oneof(
      fc.string({
        unit: fc.constantFrom("<", ">", "&", '"', "'", "/", "=", " ", "\n", "a", "é"),
        minLength: 1,
        maxLength: 24,
      }),
      fc.string({ unit: "binary", minLength: 1, maxLength: 24 }),
    )
    .filter((text) => text.trim() !== "" && text.length <= longest);

const someTexts: fc.Arbitrary<Texts> = fc.record({
  kindExcerpt: someText(300),
  totalExcerpt: someText(300),
  dateExcerpt: someText(300),
  receiverName: someText(200),
  receiverNameExcerpt: someText(300),
  receiverTaxNumberExcerpt: someText(300),
  payerName: someText(200),
  payerNameExcerpt: someText(300),
  payerTaxNumberExcerpt: someText(300),
  lineDescription: someText(200),
  lineExcerpt: someText(300),
  remark: someText(300),
  senderName: someText(200),
  sender: someText(200),
  text: someText(300),
  caption: someText(300),
  model: fc.stringMatching(/^[!-~]{1,30}$/),
  field: someText(200),
  job: someText(200),
  description: someText(200),
  supplierName: someText(200),
  supplierTaxNumber: someText(20),
  personName: someText(200),
  personId: someText(200),
  identifier: someText(200),
});

/** Texts that are all `text`. */
function everyText(text: string): Texts {
  return {
    kindExcerpt: text,
    totalExcerpt: text,
    dateExcerpt: text,
    receiverName: text,
    receiverNameExcerpt: text,
    receiverTaxNumberExcerpt: text,
    payerName: text,
    payerNameExcerpt: text,
    payerTaxNumberExcerpt: text,
    lineDescription: text,
    lineExcerpt: text,
    remark: text,
    senderName: text,
    sender: text,
    text,
    caption: text,
    model: text,
    field: text,
    job: text,
    description: text,
    supplierName: text,
    supplierTaxNumber: text,
    personName: text,
    personId: text,
    identifier: text,
  };
}

const hostile = `<script>alert("x")</script> & 'co'`;
const written = "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;co&#39;";

describe("accept-pages-show-text-as-text: what a reading, a message or a proposal holds is shown as text, never as markup", () => {
  it("shows markup in a field, a line, a remark, a sender and a caption as the text it is", async () => {
    const records = recordsHolding({
      kindExcerpt: "CUPOM",
      totalExcerpt: "TOTAL",
      dateExcerpt: "Data",
      receiverName: hostile,
      receiverNameExcerpt: "<b>Depósito</b>",
      receiverTaxNumberExcerpt: "CNPJ",
      payerName: "Cliente",
      payerNameExcerpt: "Cliente",
      payerTaxNumberExcerpt: "CPF",
      lineDescription: "<img src=x onerror=alert(1)>",
      lineExcerpt: "Brita</td></tr></table><table>",
      remark: '"><iframe src="//elsewhere.example">',
      senderName: hostile,
      sender: "5500000000001@s.whatsapp.net",
      text: "Nota",
      caption: "<a href='//elsewhere.example'>nota</a>",
      model: "invented-model-a",
      field: "items[0].<x>",
      job: "<i>cozinha</i>",
      description: "Brita <br>",
      supplierName: "<u>Depósito</u>",
      supplierTaxNumber: "00000000000000",
      personName: hostile,
      personId: "<em>sicrano</em>",
      identifier: "<s>x</s>",
    });
    const [list, gravelPage, sandPage, queue, newPerson, recorded, unrecorded] = await pagesOf(records);

    expect(list).toContain(
      `<td class="date">09/01/2026</td><td><a class="sender" href="${contractorPath}">${written}</a></td>`,
    );
    expect(gravelPage).toContain(
      `<dt>Recebedor</dt><dd>${written}<span class="excerpt">&lt;b&gt;Depósito&lt;/b&gt;</span></dd>`,
    );
    expect(gravelPage).toContain(
      "<tr><td>&lt;img src=x onerror=alert(1)&gt;" +
        '<span class="excerpt">Brita&lt;/td&gt;&lt;/tr&gt;&lt;/table&gt;&lt;table&gt;</span></td>',
    );
    expect(gravelPage).toContain(
      '<li class="excerpt">&quot;&gt;&lt;iframe src=&quot;//elsewhere.example&quot;&gt;</li>',
    );
    expect(gravelPage).toContain(
      `<li><p class="who"><strong><a class="sender" href="${contractorPath}">${written}</a></strong>, 09/01/2026 às 12:05</p>`,
    );
    expect(gravelPage).toContain('<p class="words">&lt;a href=&#39;//elsewhere.example&#39;&gt;nota&lt;/a&gt;</p>');
    expect(sandPage).toContain("no campo <code>items[0].&lt;x&gt;</code>");
    expect(queue).toContain(
      '<h2 class="question" id="pergunta">Registrar este recibo de R$\u00a0480,00 em &lt;i&gt;cozinha&lt;/i&gt;?</h2>',
    );
    expect(queue).toContain('<span class="qm">&lt;u&gt;Depósito&lt;/u&gt; · 14/01/2026</span>');
    expect(queue).toContain('id="obra" name="obra" value="&lt;i&gt;cozinha&lt;/i&gt;">');
    expect(queue).toContain('<option value="&lt;i&gt;cozinha&lt;/i&gt;">');
    expect(queue).toContain('id="descricao" name="descricao" value="Brita &lt;br&gt;">');
    expect(queue).toContain(
      '<span class="m">Brita &lt;br&gt;</span><span class="m">&lt;u&gt;Depósito&lt;/u&gt; · 14/01/2026</span>',
    );
    expect(queue).toContain(`<span class="qq">Empreiteiro Inventado e ${written} são a mesma pessoa?</span>`);
    expect(queue).toContain(`<span class="qq">${written} é ${written}?</span>`);
    expect(queue).toContain(
      '<span class="qq">De quem é «&lt;&lt;s&gt;x&lt;/s&gt;»? A pessoa não está mais registrada.</span>',
    );
    expect(newPerson).toContain(`<span class="m">${written}</span><span class="m">1 documento, como recebedor</span>`);
    expect(newPerson).toContain(`<span class="where"><strong>Nos documentos</strong>, como ${written}</span>`);
    expect(newPerson).toContain(`<span>Uma pessoa: ${written}</span>`);
    expect(recorded).toContain(`<span>${written} passa a ter também:</span>`);
    expect(unrecorded).toContain('<div class="to-line"><span>A pessoa não está mais registrada.</span></div>');
    for (const page of [list, gravelPage, sandPage, queue, newPerson, recorded, unrecorded]) {
      expect(page).not.toMatch(/<script|<b>|<img src=x|<iframe src="\/\/|<a href='|<i>|<u>|<br>|<em>|<s>/);
      expect(page).not.toContain("sicrano");
    }
  });

  it("shows any text in every field as itself, leaving the page's markup and attributes but the code in a sender's address as they are", async () => {
    const neutral = await pagesOf(recordsHolding(everyText("x")));

    await fc.assert(
      fc.asyncProperty(someTexts, async (texts) => {
        const pages = await pagesOf(recordsHolding(texts));

        expect(pages.map(senderTagsOf)).toEqual(neutral.map(senderTagsOf));
        const { personId: _never, sender: _id, ...shown } = texts;
        for (const text of Object.values(shown)) {
          expect(pages.some((page) => page.includes(asText(text)))).toBe(true);
        }
      }),
    );
  });
});

/**
 * The tags of a page, each address of a page under Pessoas, which holds the code of an entry's key and maybe a period,
 * made one but for its period, and the job and the description the form that corrects an item holds, and the jobs it
 * offers, each made one.
 */
const senderTagsOf = (page: string) =>
  tagsOf(
    page
      .replace(/ (href|action)="\/pessoas\/[0-9a-f]{32}(?=["?])/g, ' $1="/pessoas/…')
      .replace(/ (name="(?:obra|descricao)") value="[^"]*"/g, " $1 value")
      .replace(/<option value="[^"]*">/g, "<option value>"),
  );

/** Every text the pages of Pessoas show from the records: a person's name, a sender's, a counterparty's, a party's. */
type PeopleTexts = {
  readonly personName: string;
  readonly senderName: string;
  readonly counterparty: string;
  readonly partyName: string;
  /** The id of a sender with no name, which no page shows. */
  readonly sender: string;
};

/**
 * The pages of Pessoas, the list under every filter and the page of each entry, and the documents' list and the
 * gravel's page, of records whose texts are `texts`: a person recorded holding the contractor's id, who sent the
 * gravel's receipt under the sender's name; a sender with no name, `sender`, whose id the person is proposed to hold;
 * the receipt's receiver; and a counterparty at the bank. Each is an entry of its own, so the list's order and rows are
 * the same whatever the texts, but for the circle's tint of the person, which depends on their name.
 */
async function peoplePagesOf(texts: PeopleTexts): Promise<readonly string[]> {
  const named: Message = { ...gravel, senderName: texts.senderName, text: texts.personName };
  const stranger: Message = { ...sand, message: "3EB0STRANGER", sender: texts.sender, senderName: undefined };
  const reading = readingOf({
    receiver: {
      name: { state: "read", value: texts.partyName, excerpt: "x" },
      taxNumber: { state: "read", value: "00000000000", excerpt: "x" },
    },
  });
  const records: Records = {
    ...recordsOf({
      observations: [kept(named), kept(stranger)],
      attachments: [fetchedFile(named, contents.gravel)],
      readings: [readFile(contents.gravel, reading)],
      proposals: [
        proposalOf("who-is-who:stranger", [
          {
            kind: "add-identifier",
            person: "person:recorded",
            identifier: { kind: "chat-sender", source: "wacli", value: texts.sender },
          },
        ]),
      ],
    }),
    bank: bankOf([invented("t", { counterparty: texts.counterparty })]),
    people: [
      {
        id: "person:recorded",
        name: texts.personName,
        identifiers: [{ kind: "chat-sender", source: "wacli", value: gravel.sender ?? "" }],
      },
    ],
  };
  const view = { business: undefined, file: holding({ [contents.gravel]: png }), today: "2026-01-10", keys };
  const get = async (address: string) => {
    const [path = "", query = ""] = address.split(/(?=\?)/);
    return String((await respond(records, view, { method: "GET", path, query })).body);
  };
  const list = await get("/pessoas");
  const entries = [...list.matchAll(/<a href="(\/pessoas\/[^"]*)">/g)].map((match) =>
    String(match[1]).replaceAll("&#39;", "'").replaceAll("&amp;", "&"),
  );
  const filters = ["registradas", "conversa", "documentos", "banco"].map((filter) => `/pessoas?mostrar=${filter}`);
  const others = [...filters, ...entries, "/documentos", `/documentos/${contents.gravel}`];
  return [list, ...(await Promise.all(others.map(get)))];
}

/**
 * The tags of a page of Pessoas: each address of an entry's page made one, the tint of a circle made one, and the name
 * the field of the form that registers an entry holds, its value, made one.
 */
const peopleTagsOf = (page: string) =>
  senderTagsOf(
    page
      .replace(/class="av t\d/g, 'class="av t')
      .replace(/ name="nome" type="text" value="[^"]*"/g, ' name="nome" value'),
  );

/** Texts for the pages of Pessoas that keep each entry apart: a counterparty with a key, not the party's. */
const somePeopleTexts: fc.Arbitrary<PeopleTexts> = fc
  .record({
    personName: someText(200),
    senderName: someText(200),
    counterparty: someText(200),
    partyName: someText(200),
    sender: someText(200),
  })
  .filter(
    ({ counterparty, partyName }) =>
      nameKey(counterparty) !== undefined && nameKey(counterparty) !== nameKey(partyName),
  );

describe("accept-pages-show-text-as-text: what the records hold is shown on the pages of Pessoas as text, never as markup", () => {
  it("shows markup in a person's name, a sender's, a counterparty's and a party's as the text it is", async () => {
    const [list = "", ...pages] = await peoplePagesOf({
      personName: hostile,
      senderName: "<b>Empreiteiro</b>",
      counterparty: '"><iframe src="//elsewhere.example">',
      partyName: "<img src=x onerror=alert(1)>",
      sender: "<em>sicrano</em>",
    });

    expect(list).toContain(
      `<span class="person-text"><a href="/pessoas/${codeOf("p:person:recorded")}">${written}</a>`,
    );
    expect(list).toContain('">&quot;&gt;&lt;iframe src=&quot;//elsewhere.example&quot;&gt;</a>');
    expect(list).toContain('">&lt;img src=x onerror=alert(1)&gt;</a>');
    expect(list).toContain('">Remetente sem nome</a>');
    expect(pages.join("")).toContain("&lt;b&gt;Empreiteiro&lt;/b&gt;");
    expect(pages.join("")).toContain(
      ' name="nome" type="text" value="&quot;&gt;&lt;iframe src=&quot;//elsewhere.example&quot;&gt;" maxlength="200" required>',
    );
    for (const page of [list, ...pages]) {
      expect(page).not.toMatch(/<script|<b>|<img src=x|<iframe src="\/\/|<em>/);
      expect(page.replace(/<[^>]*>/g, " ")).not.toContain("sicrano");
    }
  });

  it("shows any text as itself, leaving the pages' markup as it is but the code in an entry's address, a circle's tint and the name in the field of the form that registers an entry", async () => {
    const neutral = await peoplePagesOf({
      personName: "x",
      senderName: "y",
      counterparty: "z",
      partyName: "w",
      sender: "v",
    });

    expect(neutral.length).toBe(11);
    await fc.assert(
      fc.asyncProperty(somePeopleTexts, async (texts) => {
        const pages = await peoplePagesOf(texts);

        expect(pages.map(peopleTagsOf)).toEqual(neutral.map(peopleTagsOf));
        expect(pages.join("")).toContain(`<p class="words">${asText(texts.personName)}</p>`);
        const { sender: _id, ...shown } = texts;
        for (const text of Object.values(shown)) {
          expect(pages.some((page) => page.includes(asText(text)))).toBe(true);
        }
      }),
    );
  });
});

/** Every text the money page shows from a bank movement. */
type BankTexts = { readonly counterparty: string; readonly description: string; readonly bankDescription: string };

/**
 * The money page of the invented week's period, under each filter that lists it, of one movement on a card, between the
 * owner's accounts, whose texts are `texts`.
 */
async function moneyPagesOf(texts: BankTexts): Promise<readonly string[]> {
  const records = recordsWith(
    bankOf([invented("t", { ...texts, accountKind: "card", classification: "internal_transfer" })]),
  );
  const queries = ["", "&filtro=suas-contas", "&filtro=cartao"].map(
    (filter) => `?de=2026-01-05&ate=2026-01-11${filter}`,
  );
  const answers = await Promise.all(
    queries.map((query) =>
      respond(
        records,
        { business: undefined, file: holding({}), today: "2026-01-10", keys },
        { method: "GET", path: "/dinheiro", query },
      ),
    ),
  );
  return answers.map(({ body }) => String(body));
}

describe("accept-pages-show-text-as-text: what a bank movement holds is shown on the money page as text, never as markup", () => {
  it("shows markup in a counterparty and in the descriptions as the text it is", async () => {
    const [page = ""] = await moneyPagesOf({
      counterparty: hostile,
      description: '"><iframe src="//elsewhere.example">',
      bankDescription: "<img src=x onerror=alert(1)>",
    });

    expect(page).toContain(
      `<td class="who" role="cell">${written}</td><td class="desc" role="cell">&quot;&gt;&lt;iframe ` +
        "src=&quot;//elsewhere.example&quot;&gt;" +
        '<span class="bank-text">&lt;img src=x onerror=alert(1)&gt;</span></td>',
    );
    expect(page).not.toMatch(/<script|<img src=x|<iframe src="\/\//);
  });

  it("shows any text of a movement as itself, only in the content of an element, leaving the page's markup as it is", async () => {
    const neutral = await moneyPagesOf({ counterparty: "x", description: "y", bankDescription: "z" });
    const texts = fc
      .record({ counterparty: someText(200), description: someText(200), bankDescription: someText(200) })
      .filter(({ description, bankDescription }) => description !== bankDescription);

    await fc.assert(
      fc.asyncProperty(texts, async (bankTexts) => {
        const pages = await moneyPagesOf(bankTexts);

        expect(pages.map(tagsOf)).toEqual(neutral.map(tagsOf));
        for (const page of pages) {
          for (const text of Object.values(bankTexts)) {
            expect(page).toContain(`>${asText(text)}<`);
          }
        }
      }),
    );
  });
});

/**
 * The page of the gravel's receipt, of R$ 480,00 on 14 January 2026 with no party named, beside one movement of its
 * total three days before, whose texts are `texts`.
 */
async function nearPageOf(texts: BankTexts): Promise<string> {
  const unnamed = { name: absent, taxNumber: absent };
  const records = {
    ...recordsOf({
      observations: [kept(gravel)],
      attachments: [fetchedFile(gravel, contents.gravel)],
      readings: [readFile(contents.gravel, readingOf({ receiver: unnamed, payer: unnamed }))],
    }),
    bank: bankOf([
      invented("t", { ...texts, amount: centavos(480_00), direction: "out", date: "2026-01-11T15:00:00.000Z" }),
    ]),
  };
  const answer = await respond(
    records,
    { business: undefined, file: holding({ [contents.gravel]: png }), today: "2026-01-10", keys },
    { method: "GET", path: `/documentos/${contents.gravel}`, query: "" },
  );
  return String(answer.body);
}

describe("accept-pages-show-text-as-text: what a bank movement holds is shown on a document's page as text, never as markup", () => {
  it("shows markup in a counterparty and in the descriptions of a movement near the document as the text it is", async () => {
    const page = await nearPageOf({
      counterparty: hostile,
      description: '"><iframe src="//elsewhere.example">',
      bankDescription: "<img src=x onerror=alert(1)>",
    });

    expect(page).toContain(
      `<td class="who" role="cell">${written}</td><td class="desc" role="cell">&quot;&gt;&lt;iframe ` +
        "src=&quot;//elsewhere.example&quot;&gt;" +
        '<span class="bank-text">&lt;img src=x onerror=alert(1)&gt;</span><span class="near">3 dias antes</span>' +
        `<span class="pay-note">Registra também ${written} em Pessoas.</span><form class="pay"`,
    );
    expect(page).not.toMatch(/<script|<img src=x|<iframe src="\/\//);
  });

  it("shows any text of a movement near the document as itself, only in the content of an element, leaving the page's markup as it is", async () => {
    // A counterparty with no letter or digit names nobody: no button then, only why, as for a neutral one of the same.
    const named = await nearPageOf({ counterparty: "x", description: "y", bankDescription: "z" });
    const unnamed = await nearPageOf({ counterparty: "-", description: "y", bankDescription: "z" });
    const texts = fc
      .record({ counterparty: someText(200), description: someText(200), bankDescription: someText(200) })
      .filter(({ description, bankDescription }) => description !== bankDescription);

    await fc.assert(
      fc.asyncProperty(texts, async (bankTexts) => {
        const page = await nearPageOf(bankTexts);
        const neutral = nameKey(bankTexts.counterparty) === undefined ? unnamed : named;

        expect(tagsOf(page)).toEqual(tagsOf(neutral));
        for (const text of Object.values(bankTexts)) {
          expect(page).toContain(`>${asText(text)}<`);
        }
      }),
    );
  });
});

/** Hoje, for the invented week's period, of a movement with a counterparty and one without, holding `texts`. */
async function homePageOf(texts: BankTexts): Promise<string> {
  const records = recordsWith(
    bankOf([
      invented("named", { counterparty: texts.counterparty, description: "x", bankDescription: "y" }),
      invented("unnamed", {
        date: "2026-01-10T11:00:00.000Z",
        counterparty: undefined,
        description: texts.description,
        bankDescription: texts.bankDescription,
      }),
    ]),
  );
  const answer = await respond(
    records,
    { business: undefined, file: holding({}), today: "2026-01-10", keys },
    { method: "GET", path: "/", query: "?de=2026-01-05&ate=2026-01-11" },
  );
  return String(answer.body);
}

describe("accept-pages-show-text-as-text: what a bank movement holds is shown on Hoje as text, never as markup", () => {
  it("shows markup in a counterparty and in a description as the text it is", async () => {
    const page = await homePageOf({
      counterparty: hostile,
      description: "<img src=x onerror=alert(1)>",
      bankDescription: "z",
    });

    expect(page).toContain(`<span class="who">${written}</span>`);
    expect(page).toContain('<span class="who">&lt;img src=x onerror=alert(1)&gt;</span>');
    expect(page).not.toMatch(/<script|<img src=x/);
  });

  it("shows any counterparty and description as itself, only in the content of an element, leaving the page's markup as it is", async () => {
    const neutral = await homePageOf({ counterparty: "x", description: "y", bankDescription: "z" });
    const texts = fc.record({
      counterparty: someText(200),
      description: someText(200),
      bankDescription: someText(200),
    });

    await fc.assert(
      fc.asyncProperty(texts, async (bankTexts) => {
        const page = await homePageOf(bankTexts);

        expect(tagsOf(page)).toEqual(tagsOf(neutral));
        expect(page).toContain(`<span class="who">${asText(bankTexts.counterparty)}</span>`);
        expect(page).toContain(`<span class="who">${asText(bankTexts.description)}</span>`);
      }),
    );
  });
});

/** Every text the jobs' pages show from an item: its job, its supplier and its description. */
type ItemTexts = { readonly job: string; readonly supplierName: string; readonly description: string };

/**
 * The list of jobs, the job's page, and A conferir's line of the confirmation of its item and the item's decided page,
 * of one item recorded for a job, holding `texts`, confirmed from the gravel's receipt, while another waits for it.
 */
async function jobPagesOf(texts: ItemTexts): Promise<readonly string[]> {
  const item = proposedItem(contents.gravel, texts);
  const confirmed: Proposal = {
    ...itemProposal(item, "confirmed"),
    version: 2,
    decisions: [
      {
        id: "confirm",
        proposal: itemProposal(item).id,
        expectedVersion: 1,
        author: "owner",
        at: "2026-12-10T17:05:00.000Z",
        action: "confirm",
      },
    ],
  };
  const records: Records = {
    ...recordsOf({ proposals: [confirmed, itemProposal(proposedItem(contents.sand, { job: texts.job }))] }),
    ledger: ledgerOf([], [], [], [item]),
  };
  const code = codeOf(confirmed.id);
  const addresses = ["/obras", `/obras/${codeOf(texts.job)}`, `/conferir/${code}`, `/conferir?feito=${code}`];
  const answers = await Promise.all(
    addresses.map((address) => {
      const [path = "", query = ""] = address.split(/(?=\?)/);
      return respond(
        records,
        { business: "Empreiteiro", file: holding({}), today: "2026-01-10", keys },
        {
          method: "GET",
          path,
          query,
        },
      );
    }),
  );
  return answers.map(({ body }) => String(body));
}

/**
 * The tags of a page, each address of a job's page, which holds the code of the job's name, made one, and so the job
 * and the description the form that corrects an item holds, and the jobs it offers.
 */
const jobTagsOf = (page: string) =>
  tagsOf(
    page
      .replace(/ href="\/obras\/[0-9a-f]{32}"/g, ' href="/obras/…"')
      .replace(/ (name="(?:obra|descricao)") value="[^"]*"/g, " $1 value")
      .replace(/<option value="[^"]*">/g, "<option value>"),
  );

describe("accept-pages-show-text-as-text: what an item holds is shown on the jobs' pages as text, never as markup", () => {
  it("shows markup in a job, a supplier and a description as the text it is", async () => {
    const [list = "", job = "", decided = "", done = ""] = await jobPagesOf({
      job: hostile,
      supplierName: "<u>Depósito</u>",
      description: '"><iframe src="//elsewhere.example">',
    });
    const link = `/obras/${codeOf(hostile)}`;

    expect(list).toContain(`<li><a href="${link}"><span class="job">${written}<span class="sub">1 recibo`);
    expect(job).toContain(`<h1>${written}</h1>`);
    expect(job).toContain(
      '<td class="who" role="cell">&lt;u&gt;Depósito&lt;/u&gt;</td><td class="desc" role="cell">&quot;&gt;' +
        "&lt;iframe src=&quot;//elsewhere.example&quot;&gt;</td>",
    );
    for (const page of [decided, done]) {
      expect(page).toContain(`<a class="to-job" href="${link}">Ver na obra</a>`);
    }
    for (const page of [list, job, decided, done]) {
      expect(page).not.toMatch(/<script|<u>|<iframe src="\/\//);
    }
  });

  it("shows any text of an item as itself, only in the content of an element or the value of a field of the correction, leaving the pages' markup as it is", async () => {
    const neutral = await jobPagesOf({ job: "x", supplierName: "y", description: "z" });
    const jobText = fc
      .string({ unit: fc.constantFrom("<", ">", "&", '"', "'", "/", "=", " ", "%", "?", "#", "a", "é"), minLength: 1 })
      .filter((text) => text.trim() !== "");
    const texts = fc.record({ job: jobText, supplierName: someText(200), description: someText(200) });

    await fc.assert(
      fc.asyncProperty(texts, async (itemTexts) => {
        const pages = await jobPagesOf(itemTexts);

        expect(pages.map(jobTagsOf)).toEqual(neutral.map(jobTagsOf));
        expect(pages[0]).toContain(`<span class="job">${asText(itemTexts.job)}<span class="sub">`);
        expect(pages[1]).toContain(`<h1>${asText(itemTexts.job)}</h1>`);
        expect(pages[1]).toContain(`<td class="who" role="cell">${asText(itemTexts.supplierName)}</td>`);
        expect(pages[1]).toContain(`<td class="desc" role="cell">${asText(itemTexts.description)}</td>`);
        for (const page of pages.slice(2)) {
          expect(page).toContain(`<a class="to-job" href="/obras/${codeOf(itemTexts.job)}">Ver na obra</a>`);
        }
        expect(pages[3]).toContain(`name="obra" value="${asText(itemTexts.job)}">`);
        expect(pages[3]).toContain(`<datalist id="obras"><option value="${asText(itemTexts.job)}"></datalist>`);
      }),
    );
  });
});
