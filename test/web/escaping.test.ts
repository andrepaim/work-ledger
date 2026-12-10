import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Message } from "../../src/core/conversation.ts";
import type { Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { fetchedFile } from "../core/conversation-support.ts";
import { failedFile, readFile } from "../core/reading-support.ts";
import { bankOf, invented, recordsWith } from "./money-support.ts";
import {
  contents,
  forwarded,
  gravel,
  holding,
  itemProposal,
  kept,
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
  readonly sender: string;
  readonly text: string;
  readonly caption: string;
  readonly model: string;
  readonly field: string;
  readonly job: string;
  readonly description: string;
  readonly supplierName: string;
  readonly supplierTaxNumber: string;
};

/**
 * Records whose texts are `texts`: the gravel's photo, read and proposed, sent by a named sender with words and
 * forwarded by one known only by number with a caption; and the sand's photo, whose reading failed at a field.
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
  return recordsOf({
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
}

/** The list of documents and the page of each of the two, as served for `records`. */
async function pagesOf(records: Records): Promise<readonly string[]> {
  const file = holding({ [contents.gravel]: png });
  const paths = ["/documentos", `/documentos/${contents.gravel}`, `/documentos/${contents.sand}`];
  const answers = await Promise.all(
    paths.map((path) =>
      respond(records, { business: undefined, file, today: "2026-01-10" }, { method: "GET", path, query: "" }),
    ),
  );
  return answers.map(({ body }) => String(body));
}

const tagsOf = (page: string) => page.match(/<[^>]*>/g);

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
      job: "cozinha",
      description: "Brita",
      supplierName: "Depósito",
      supplierTaxNumber: "00000000000000",
    });
    const [list, gravelPage, sandPage] = await pagesOf(records);

    expect(list).toContain(`<td class="date">09/01/2026</td><td>${written}</td>`);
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
    expect(gravelPage).toContain(`<li><p class="who"><strong>${written}</strong>, 09/01/2026 às 12:05</p>`);
    expect(gravelPage).toContain('<p class="words">&lt;a href=&#39;//elsewhere.example&#39;&gt;nota&lt;/a&gt;</p>');
    expect(sandPage).toContain("no campo <code>items[0].&lt;x&gt;</code>");
    for (const page of [list, gravelPage, sandPage]) {
      expect(page).not.toMatch(/<script|<b>|<img src=x|<iframe src="\/\/|<a href='/);
    }
  });

  it("shows any text in every field as itself, leaving the page's markup and attributes as they are", async () => {
    const neutral = await pagesOf(recordsHolding(everyText("x")));

    await fc.assert(
      fc.asyncProperty(someTexts, async (texts) => {
        const pages = await pagesOf(recordsHolding(texts));

        expect(pages.map(tagsOf)).toEqual(neutral.map(tagsOf));
        for (const text of Object.values(texts)) {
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
        { business: undefined, file: holding({}), today: "2026-01-10" },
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
    { business: undefined, file: holding({}), today: "2026-01-10" },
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
