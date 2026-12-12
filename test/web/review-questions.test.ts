import { describe, expect, it } from "vitest";
import type { Appearance } from "../../src/core/appearances.ts";
import { emptyBank } from "../../src/core/bank.ts";
import { emptyLedger } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { defaultProfile } from "../../src/core/profile.ts";
import type { Question } from "../../src/core/review.ts";
import {
  detailWords,
  mutedWords,
  paymentLine,
  paymentQuestion,
  questionWords,
} from "../../src/web/review-questions.ts";
import { kitchen } from "../connectors/wacli-support.ts";
import { hashOf } from "../core/conversation-support.ts";
import { failedFile, readFile } from "../core/reading-support.ts";
import { readingOf, readKind } from "./support.ts";

/** Nothing kept: no reading and an empty bank, which the words of who is who do not read. */
const kept = { readings: [], bank: emptyBank, ledger: emptyLedger, people: [], profile: defaultProfile };

// The words of who is who for appearances the invented Friday does not have: someone in the chat with no name who
// wrote once over several days, a counterparty of the bank written two ways that moved once, and parties of documents
// no longer kept, one under a name the bank also wrote. Every name, number and hash is invented.

const chat: Appearance = {
  in: "chat",
  identifiers: [{ kind: "chat-sender", source: "wacli", value: "5500000000009@s.whatsapp.net" }],
  names: [],
  messages: 1,
  first: "2026-01-05T12:00:00Z",
  last: "2026-01-10T02:59:59Z",
  conversations: [kitchen],
};

const bank: Extract<Appearance, { readonly in: "bank" }> = {
  in: "bank",
  identifiers: [{ kind: "name", value: "marina souza" }],
  names: ["MARINA SOUZA", "Marina Souza"],
  movements: 1,
  cameIn: centavos(0),
  wentOut: centavos(12_990),
  first: "2026-01-06T12:00:00.000Z",
  last: "2026-01-06T12:00:00.000Z",
};

const documents = (name: string, file: number): Extract<Appearance, { readonly in: "documents" }> => ({
  in: "documents",
  identifiers: [{ kind: "name", value: name.toLowerCase() }],
  names: [name],
  taxNumber: undefined,
  asReceiver: 1,
  asPayer: 0,
  files: [hashOf(file)],
});

const question: Extract<Question, { readonly as: "new-person" }> = {
  kind: "people",
  as: "new-person",
  registered: false,
  mine: false,
  person: { id: "person:marina", name: "Marina", identifiers: [] },
  identifiers: [],
  appearances: [chat, bank, documents("Marina L", 0xb1), documents("MARINA SOUZA", 0xb2)],
};

describe("accept-review-who-is-who: why a registration undone is asked", () => {
  it("says the owner registered the person and undid it, the rest of the question as for any new person", () => {
    const registered = detailWords({ ...question, registered: true }, [], kept);
    const engines = detailWords(question, [], kept);

    expect(registered).toContain(
      '<h3 class="label">Por que estou perguntando</h3><p>Você registrou esta pessoa e depois desfez. Confirme para ' +
        "registrar de novo, ou recuse.</p></section>",
    );
    expect(registered.replace(/<p>Você registrou[^<]*<\/p>/, "")).toBe(engines.replace(/<p>Os nomes[^<]*<\/p>/, ""));
    expect(questionWords({ ...question, registered: true }, kept)).toBe(questionWords(question, kept));
  });
});

describe("accept-review-who-is-who: the words of who is who for every kind of appearance", () => {
  it("asks by the first name each appearance shows, each once, and says each place once", () => {
    expect(questionWords(question, kept)).toBe("MARINA SOUZA e Marina L são a mesma pessoa?");
    expect(mutedWords(question, kept)).toBe("na conversa · no banco · nos documentos");
  });

  it("says a chat with no name has none, and counts one message and one movement in the singular", () => {
    const detail = detailWords(question, [], kept);

    expect(detail).toContain(
      '<span class="t">Na conversa</span><span class="m">Sem nome</span><span class="m">1 mensagem</span>',
    );
    expect(detail).toContain(
      '<span class="t">No banco</span><span class="m">MARINA SOUZA, Marina Souza</span><span class="m">1 movimento: ' +
        'saiu <span class="amt"><span class="cur">R$ </span>129,90</span></span>',
    );
  });

  it("gives the first and last days in São Paulo, every way the bank wrote the name, and documents no longer kept", () => {
    expect(detailWords(question, [], kept)).toContain(
      '<ul class="facts"><li><span class="where"><strong>Na conversa</strong></span><span>De 05/01/2026 a 09/01/2026' +
        '</span></li><li><span class="where"><strong>No banco</strong>, como MARINA SOUZA</span><span>Em 06/01/2026' +
        '</span><span>Escrito como «MARINA SOUZA», «Marina Souza»</span></li><li><span class="where"><strong>Nos ' +
        "documentos</strong>, como Marina L</span><span>Os documentos não estão mais guardados.</span></li><li>" +
        '<span class="where"><strong>Nos documentos</strong>, como MARINA SOUZA</span><span>Os documentos não estão ' +
        "mais guardados.</span></li></ul>",
    );
  });

  it("titles the evidence of an appearance by its place and its first name, escaped", () => {
    const named = { ...documents("Marina L", 0xb1), names: ["<b>Marina</b>", "Marina Souza"] };
    const detail = detailWords({ ...question, appearances: [named] }, [], kept);

    expect(detail).toContain(
      '<li><span class="where"><strong>Nos documentos</strong>, como &lt;b&gt;Marina&lt;/b&gt;</span>',
    );
  });
});

/** The numbers the card of `appearance` gives, alone in a question. */
function numbersOf(appearance: Appearance): string | undefined {
  const detail = detailWords({ ...question, appearances: [appearance] }, [], kept);
  return /<span class="ev-text"><span class="t">[^<]*<\/span><span class="m">[^<]*<\/span><span class="m">(.*?)<\/span><\/span><\/div>/.exec(
    detail,
  )?.[1];
}

const reais = (written: string) => `<span class="amt"><span class="cur">R$ </span>${written}</span>`;

describe("accept-review-who-is-who: the numbers of an appearance leave out a side that is zero", () => {
  it("says what came in, what went out, or both, of the bank's movements", () => {
    const moved = (movements: number, cameIn: number, wentOut: number) =>
      numbersOf({ ...bank, movements, cameIn: centavos(cameIn), wentOut: centavos(wentOut) });

    expect(moved(2, 580_000, 0)).toBe(`2 movimentos: entrou ${reais("5.800,00")}`);
    expect(moved(1, 0, 13_490)).toBe(`1 movimento: saiu ${reais("134,90")}`);
    expect(moved(3, 580_000, 13_490)).toBe(`3 movimentos: entrou ${reais("5.800,00")}, saiu ${reais("134,90")}`);
    expect(moved(1, 0, 0)).toBe("1 movimento");
  });

  it("says whether the documents have them as receiver, as payer, or both", () => {
    const party = (files: number, asReceiver: number, asPayer: number) =>
      numbersOf({
        ...documents("Marina L", 0xb1),
        asReceiver,
        asPayer,
        files: Array.from({ length: files }, (_, index) => hashOf(0xc0 + index)),
      });

    expect(party(3, 3, 0)).toBe("3 documentos, como recebedor");
    expect(party(1, 1, 0)).toBe("1 documento, como recebedor");
    expect(party(2, 0, 2)).toBe("2 documentos, como pagador");
    expect(party(1, 0, 1)).toBe("1 documento, como pagador");
    expect(party(3, 2, 1)).toBe("3 documentos: 2 como recebedor, 1 como pagador");
    expect(party(1, 1, 1)).toBe("1 documento: 1 como recebedor, 1 como pagador");
    expect(party(1, 0, 0)).toBe("1 documento");
  });
});

describe("accept-pairs-in-review: a question of a payment reads the same whether a pair asks it or a proposal kept", () => {
  it("names the document by its kind read, a receipt or a proof of payment, and else as a document", () => {
    const of = (kind: Parameters<typeof readKind>[0]) =>
      paymentQuestion(readFile("h", readingOf({ kind: readKind(kind) })));

    expect(of("receipt")).toBe("Este movimento pagou este recibo?");
    expect(of("payment-proof")).toBe("Este movimento pagou este comprovante?");
    expect(of("quote")).toBe("Este movimento pagou este documento?");
    expect(of("other")).toBe("Este movimento pagou este documento?");
    expect(paymentQuestion(readFile("h", readingOf({ kind: { state: "absent" } })))).toBe(
      "Este movimento pagou este documento?",
    );
    expect(paymentQuestion(failedFile("h"))).toBe("Este movimento pagou este documento?");
    expect(paymentQuestion(undefined)).toBe("Este movimento pagou este documento?");
  });

  it("says under it the other side's name, the amount and the day of the movement, leaving out what is not known", () => {
    expect(paymentLine("Depósito <Exemplo>", centavos(480_00), "2026-01-15")).toBe(
      "Depósito &lt;Exemplo&gt; · R$\u00a0480,00 · 15/01/2026",
    );
    expect(paymentLine(undefined, centavos(480_00), "2026-01-15")).toBe("R$\u00a0480,00 · 15/01/2026");
    expect(paymentLine("Depósito Exemplo", centavos(480_00), undefined)).toBe("Depósito Exemplo · R$\u00a0480,00");
    expect(paymentLine(undefined, centavos(480_00), undefined)).toBe("R$\u00a0480,00");
  });
});
