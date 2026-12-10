import { describe, expect, it } from "vitest";
import type { Payment } from "../../src/core/ledger.ts";
import type { Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { readFile } from "../core/reading-support.ts";
import { paidStreet } from "./payment-support.ts";
import { personIdOf, streetKeys } from "./registration-support.ts";
import { codeOf, contents, holding, keys, mainOf, readingOf, readKind, walkTimeout } from "./support.ts";

// What a movement pays, said in the money page's table wherever it lists the movement: on Dinheiro and in an entry's
// money under Pessoas, over the invented street whose depot's receipt for the gravel the owner said a PIX paid. Every
// name, number, id and amount here is invented.

/** The answer to a GET of `address`, a path and maybe a query, of `records`. */
const ask = (address: string, records: Records) => {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  return respond(
    records,
    { business: undefined, file: holding({}), today: "2026-01-20", keys },
    { method: "GET", path, query },
  );
};

/** The page at `address` of `records`, whole. */
const pageAt = async (address: string, records: Records) => String((await ask(address, records)).body);

/** What is under each description of the table at `address` of `records`, in its order, without icons. */
const descriptionsAt = async (address: string, records: Records) =>
  [...mainOf(await pageAt(address, records)).matchAll(/<td class="desc" role="cell">(.*?)<\/td>/g)].map(
    (match) => match[1],
  );

/** A proof of payment read of the gravel's total and day, which no payment names, near the same movements. */
const proof = () => readFile(contents.late, readingOf({ kind: readKind("payment-proof") }));

/** `records` with the proof read too. */
const withProof = (records: Records): Records => ({ ...records, readings: [...records.readings, proof()] });

/** `records` with its one payment changed by `fields`. */
const paymentAs = (records: Records, fields: Partial<Payment>): Records => ({
  ...records,
  ledger: { ...records.ledger, payments: records.ledger.payments.map((each) => ({ ...each, ...fields })) },
});

const pix = 'Pagamento<span class="bank-text">PAGAMENTO PIX</span>';
const gravelLink = `<a href="/documentos/${contents.gravel}#no-banco">Recibo de 14/01/2026</a>`;
const proofLink = `<a href="/documentos/${contents.late}#no-banco">Comprovante de pagamento de 14/01/2026</a>`;
const paidLine = (words: string) => `<span class="paid">${words}</span>`;
const nearLine = (links: string) => `<span class="near">Parece com: ${links}</span>`;

describe("accept-payment-in-money: a movement that is a payment's evidence says, in the money page's table, what it pays", () => {
  it("says Pago: and the payment's document, in place of Parece com, beside the movements still only like a document", async () => {
    expect(await descriptionsAt("/dinheiro?periodo=total", withProof(paidStreet()))).toEqual([
      `${pix}${nearLine(proofLink)}`,
      `${pix}${paidLine(`Pago: ${gravelLink}`)}`,
      `Pagamento<span class="bank-text">PAGAMENTO PIX</span>${nearLine(proofLink)}`,
    ]);
  });

  it("was, before the payment, a likeness of both documents, as each other movement near them was", async () => {
    const before = withProof({ ...paidStreet(), ledger: { ...paidStreet().ledger, payments: [], bankEvidence: [] } });

    expect(await descriptionsAt("/dinheiro?periodo=total", before)).toEqual([
      `${pix}${nearLine(`${gravelLink}, ${proofLink}`)}`,
      `${pix}${nearLine(`${gravelLink}, ${proofLink}`)}`,
      `${pix}${nearLine(`${gravelLink}, ${proofLink}`)}`,
    ]);
  });

  it("says Recebido: for a movement that came in", async () => {
    const descriptions = await descriptionsAt("/dinheiro?periodo=total", paidStreet("from-market"));

    expect(descriptions[2]).toBe(`${pix}${paidLine(`Recebido: ${gravelLink}`)}`);
  });

  it("links to each document of the payment in its order, names one read without a date by what it is alone, and one whose reading is not kept as Documento", async () => {
    const undated = readFile(contents.quote, readingOf({ date: { state: "absent" } }));
    const records = paymentAs(
      { ...withProof(paidStreet()), readings: [...withProof(paidStreet()).readings, undated] },
      { documents: [contents.late, contents.gravel, contents.voice, contents.quote] },
    );
    const descriptions = await descriptionsAt("/dinheiro?periodo=total", records);

    expect(descriptions[1]).toBe(
      `${pix}${paidLine(
        `Pago: ${proofLink}, ${gravelLink}, Documento, <a href="/documentos/${contents.quote}#no-banco">Recibo</a>`,
      )}`,
    );
  });

  it("says Pagamento registrado. alone for a payment that names no document", async () => {
    const descriptions = await descriptionsAt("/dinheiro?periodo=total", paymentAs(paidStreet(), { documents: [] }));

    expect(descriptions[1]).toBe(`${pix}${paidLine("Pagamento registrado.")}`);
  });

  it("keeps the line under every filter that lists the movement, and leaves the rows of other movements as they were", async () => {
    const records = withProof(paidStreet());

    expect(await descriptionsAt("/dinheiro?periodo=total&filtro=saidas", records)).toEqual([
      `${pix}${nearLine(proofLink)}`,
      `${pix}${paidLine(`Pago: ${gravelLink}`)}`,
    ]);
    expect(await descriptionsAt("/dinheiro?periodo=total&filtro=entradas", records)).toEqual([
      `${pix}${nearLine(proofLink)}`,
    ]);
  });

  it("draws the check mark before the words", async () => {
    expect(await pageAt("/dinheiro?periodo=total", paidStreet())).toContain(
      '<span class="paid"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.7 2.7 5-5.2"/></svg>Pago: <a href=',
    );
  });

  it(
    "links only to documents' pages that answer, at their section of the bank",
    async () => {
      const records = withProof(paidStreet());
      const page = mainOf(await pageAt("/dinheiro?periodo=total", records));
      const links = [...page.matchAll(/<span class="paid">.*?<\/span>/g)].flatMap(([line]) =>
        [...line.matchAll(/href="([^"#]+)#no-banco"/g)].map((match) => match[1] ?? ""),
      );

      expect(links).toEqual([`/documentos/${contents.gravel}`]);
      for (const address of links) {
        const answered = await pageAt(address, records);
        expect(answered).toContain('id="no-banco"');
      }
    },
    walkTimeout,
  );
});

describe("accept-payment-in-money: an entry's money under Pessoas says what its movements pay, through the same table", () => {
  it("says Pago: under the depot's movement that paid the receipt, on the page of the depot it recorded", async () => {
    const depot = `/pessoas/${codeOf(`p:${personIdOf(streetKeys.depot)}`)}`;
    const descriptions = await descriptionsAt(depot, withProof(paidStreet()));

    expect(descriptions).toEqual([`${pix}${paidLine(`Pago: ${gravelLink}`)}`]);
  });

  it("says Recebido: under the market's movement that came in, on the market's page", async () => {
    const market = `/pessoas/${codeOf(`p:${personIdOf(streetKeys.market)}`)}`;

    expect(await descriptionsAt(market, paidStreet("from-market"))).toEqual([
      `${pix}${paidLine(`Recebido: ${gravelLink}`)}`,
    ]);
  });
});
