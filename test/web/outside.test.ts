import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import { friday as demoFriday } from "../../src/demo/friday.ts";
import type { Records } from "../../src/store/rows.ts";
import type { Fonts } from "../../src/web/fonts.ts";
import { type Response, respond } from "../../src/web/respond.ts";
import { weekMovements } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import { codeOf, contents, friday, gif, holding, jpeg, keys, pdf, png, proposedItem, walkTimeout } from "./support.ts";

// The records, files and fonts here are invented: the demonstration's ledger with the invented Friday's documents and
// the invented week at the bank, a few bytes that start as a PNG, a JPEG, a PDF or a GIF, and five runs of bytes
// standing for the fonts.

/** The name of each font the stylesheet uses, with its family and weight, as the stylesheet must give them. */
const faces = [
  ["ibm-plex-sans-latin-400-normal", "IBM Plex Sans", 400],
  ["ibm-plex-sans-latin-500-normal", "IBM Plex Sans", 500],
  ["ibm-plex-sans-latin-600-normal", "IBM Plex Sans", 600],
  ["ibm-plex-mono-latin-400-normal", "IBM Plex Mono", 400],
  ["ibm-plex-mono-latin-500-normal", "IBM Plex Mono", 500],
] as const;

/** Invented bytes for each font, different for each. */
const inventedFonts = (): Fonts =>
  Object.fromEntries(
    faces.map(([name], index) => [
      name,
      new Uint8Array([0x77, 0x4f, 0x46, 0x32, index, ...new TextEncoder().encode(name)]),
    ]),
  ) as Fonts;

/** A who-is-who proposal asking whether the bank's client and the depot of the documents are one person. */
const whoIsWho: Proposal = {
  id: "who-is-who:invented",
  state: "suggested",
  version: 1,
  changes: [
    {
      kind: "record-person",
      person: {
        id: "person:cliente",
        name: "Cliente Inventado",
        identifiers: [
          { kind: "name", value: "cliente inventado" },
          { kind: "tax-number", value: "00000000000000" },
        ],
      },
    },
  ],
  decisions: [],
};

/** An item of the kitchen read from the quote and the sand's receipt, for which the gravel's proposal waits. */
const kitchenItem = () => proposedItem(contents.quote, { evidence: [contents.quote, contents.sand] });

/** The gravel's R$ 480,00, gone out on the Sunday, three days before the receipt's date. */
const nearGravel = () =>
  invented("near-gravel", { amount: centavos(480_00), direction: "out", date: "2026-01-11T15:00:00.000Z" });

/**
 * The demonstration's ledger with the kitchen's item, the invented Friday's documents and proposals, who is who, and
 * the invented week at the bank with a payment of the gravel's total near its date.
 */
const everything = (): Records => {
  const records = friday();
  return {
    ...records,
    ledger: { ...demoFriday.ledger, bankEvidence: [], items: [...demoFriday.ledger.items, kitchenItem()] },
    bank: bankOf([...weekMovements(), nearGravel()]),
    proposals: [...records.proposals, whoIsWho],
  };
};

const fridayFiles = () =>
  holding({ [contents.gravel]: png, [contents.quote]: pdf, [contents.proof]: gif, [contents.late]: jpeg });

/**
 * The answer to a GET of `address`, a path and maybe a query and a place in the page, which a browser does not send,
 * on the invented Saturday, the application given the
 * files and, unless `fonts` says otherwise, the fonts.
 */
function get(address: string, ...fonts: [Fonts | undefined] | []): Promise<Response> {
  const given = fonts.length === 0 ? inventedFonts() : fonts[0];
  const [path = "", query = ""] = String(address.split("#")[0]).split(/(?=\?)/);
  const view = { business: "Empreiteiro", file: fridayFiles(), fonts: given, today: "2026-01-10", keys };
  return respond(everything(), view, { method: "GET", path, query });
}

/** The answer to a GET of an address, the fonts given. */
type Fetch = (address: string) => Promise<Response>;

/**
 * Every page there is, by its address: the pages a link of a page leads to, from Hoje, from one not found and from Hoje
 * and the money page of two days, in order and not.
 */
async function everyPage(fetched: Fetch = get): Promise<ReadonlyMap<string, string>> {
  const pages = new Map<string, string>();
  const waiting = [
    "/",
    "/nada",
    "/?de=2026-01-05&ate=2026-01-11",
    "/?de=2026-01-11&ate=2026-01-05",
    "/dinheiro?de=2026-01-05&ate=2026-01-11",
    "/dinheiro?de=2026-01-11&ate=2026-01-05",
  ];
  for (let path = waiting.shift(); path !== undefined; path = waiting.shift()) {
    if (!pages.has(path)) {
      const body = String((await fetched(path)).body);
      pages.set(path, body);
      waiting.push(
        ...addressesIn(body).filter((each) =>
          /^\/(extrato|combinados|obras|documentos|dinheiro|conferir|pessoas)|^\/(\?|$)/.test(each),
        ),
      );
    }
  }
  return pages;
}

/** Every address a page asks for, links to or sends a form to, its entities read back: each `href`, `src` and `action`. */
function addressesIn(page: string): readonly string[] {
  return [...page.matchAll(/ (?:href|src|action|formaction)="([^"]*)"/g)].map((match) =>
    String(match[1]).replaceAll("&amp;", "&"),
  );
}

/** Every address the stylesheet asks for. */
function addressesInSheet(sheet: string): readonly string[] {
  return [...sheet.matchAll(/url\(([^)]*)\)/g)].map((match) => String(match[1]).replace(/^"|"$/g, ""));
}

/** Whether `address` is one of the application's own: a path on this machine, or a place in the same page. */
const ownAddress = (address: string) => /^\/(?!\/)/.test(address) || /^#[a-z]+$/.test(address);

const fontPath = (name: string) => `/letras/${name}.woff2`;

/**
 * `get`, answering each address once: the same records, files and fonts give the same answer to the same path and
 * query, and the pages link to the same few addresses, the navigation's among them, again and again.
 */
function once(): Fetch {
  const answers = new Map<string, Promise<Response>>();
  return (address) => {
    const asked = String(address.split("#")[0]);
    const answer = answers.get(asked) ?? get(asked);
    answers.set(asked, answer);
    return answer;
  };
}

/**
 * Checks that `address`, written in `page`, answers, as `fetched` gives it: a path with 200, and a place, in `page` or
 * in the page of the path before it, with an element that has its id.
 */
async function expectAnswered(address: string, page: string, fetched: Fetch): Promise<void> {
  const [, place] = address.split("#");
  const answer = address.startsWith("#") ? undefined : await fetched(address);
  expect([address, answer?.status ?? 200]).toEqual([address, 200]);
  if (place !== undefined) {
    const target = answer === undefined ? page : String(answer.body);
    expect([address, target.includes(` id="${place}"`)]).toEqual([address, true]);
  }
}

describe("accept-nothing-from-outside: a page asks no other machine for anything, and the fonts are the application's own", () => {
  it(
    "gives only the application's own addresses in every page, and each of them answers",
    async () => {
      const fetched = once();
      const pages = await everyPage(fetched);

      expect([...pages.keys()]).toEqual(
        expect.arrayContaining([
          "/",
          "/?periodo=outro",
          "/combinados",
          "/combinados?lado=pagar",
          "/combinados?novo=1",
          "/obras",
          `/obras/${codeOf("Reforma da cozinha")}`,
          `/obras/${codeOf("cozinha")}`,
          "/conferir",
          "/conferir?tipo=pessoas",
          `/conferir/${codeOf(whoIsWho.id)}`,
          "/pessoas",
          "/pessoas?mostrar=banco",
          `/pessoas/${codeOf('n:{"kind":"name","value":"cliente inventado"}')}?periodo=semana`,
        ]),
      );
      expect(
        [...pages.values()].filter((page) => page.includes('<form class="q-actions" method="post"')).length,
      ).toBeGreaterThan(0);
      expect(
        [...pages.values()].filter((page) => page.includes('<form class="sheet register" method="post"')).length,
      ).toBeGreaterThan(0);
      expect(pages.get(`/obras/${codeOf("cozinha")}`)).toContain(
        `<a href="/documentos/${contents.sand}">Ver documento 2</a>`,
      );
      expect(pages.get(`/obras/${codeOf("cozinha")}`)).toContain(
        '<a href="/conferir?tipo=itens">Ver em A conferir</a>',
      );
      expect([...pages.keys()]).toContain(`/documentos/${contents.gravel}#no-banco`);
      expect(pages.get("/dinheiro?de=2026-01-05&ate=2026-01-11")).toContain(
        `Parece com: <a href="/documentos/${contents.late}#no-banco">`,
      );
      expect([...pages.keys()]).toContain(`/documentos/${contents.late}#no-banco`);
      for (const [path, page] of pages) {
        for (const address of addressesIn(page)) {
          expect([path, ownAddress(address)]).toEqual([path, true]);
          await expectAnswered(address, page, fetched);
        }
      }
    },
    walkTimeout,
  );

  it(
    "carries no script in any page, the pages with a form included: no script element, no handler of an event and no address that runs one",
    async () => {
      for (const page of (await everyPage()).values()) {
        expect(page).not.toMatch(/<script|javascript:/i);
        for (const tag of page.match(/<[^>]*>/g) ?? []) {
          expect(tag).not.toMatch(/\son[a-z]+=|\sstyle=/i);
        }
      }
    },
    walkTimeout,
  );

  it("names in the stylesheet exactly the fonts the application knows, each shown at once in a fallback", async () => {
    const sheet = String((await get("/estilo.css")).body);
    const rules = sheet.match(/@font-face \{[^}]*\}/g);

    expect(sheet).toContain(`\n${(rules ?? []).join("\n")}\n`);
    expect(rules).toEqual(
      faces.map(
        ([name, family, weight]) =>
          `@font-face { font-family: "${family}"; font-style: normal; font-weight: ${weight}; font-display: swap; ` +
          `src: url("${fontPath(name)}") format("woff2"); }`,
      ),
    );
    expect(sheet).toContain('--font-ui: "IBM Plex Sans", system-ui, sans-serif;');
    expect(sheet).toContain('--font-num: "IBM Plex Mono", ui-monospace, monospace;');
  });

  it("asks in the stylesheet for nothing but those fonts, and imports nothing", async () => {
    const sheet = String((await get("/estilo.css")).body);

    expect(addressesInSheet(sheet)).toEqual(faces.map(([name]) => fontPath(name)));
    expect(sheet).not.toMatch(/@import|\/\/[a-z]/i);
  });

  it.each(faces)("serves the font %s under its name, as WOFF2, byte for byte as it was given it", async (name) => {
    const fonts = inventedFonts();

    expect(await get(fontPath(name), fonts)).toEqual({ status: 200, type: "font/woff2", body: fonts[name] });
  });

  it.each(faces)("does not find the font %s when it was given no font", async (name) => {
    const answer = await get(fontPath(name), undefined);

    expect(answer).toMatchObject({ status: 404, type: "text/html; charset=utf-8" });
    expect(answer.body).toContain("<h1>Página não encontrada</h1>");
  });

  it.each([
    ["a weight the pages do not use", "/letras/ibm-plex-sans-latin-700-normal.woff2"],
    ["the same font as WOFF", "/letras/ibm-plex-sans-latin-400-normal.woff"],
    ["a font's name without its extension", "/letras/ibm-plex-sans-latin-400-normal"],
    ["a font's name in capitals", "/letras/IBM-PLEX-SANS-LATIN-400-NORMAL.woff2"],
    ["a font's name under another folder", "/letras/x/ibm-plex-sans-latin-400-normal.woff2"],
    ["a font's name at the root", "/ibm-plex-sans-latin-400-normal.woff2"],
    ["a name every object has", "/letras/constructor.woff2"],
    ["the folder of the fonts", "/letras/"],
  ])("does not find %s", async (_what, path) => {
    expect(await get(path)).toMatchObject({ status: 404, type: "text/html; charset=utf-8" });
  });

  it("does not find a font under any name but those the stylesheet uses", async () => {
    const known = new Set(faces.map(([name]) => fontPath(name)));

    await fc.assert(
      fc.asyncProperty(
        fc.string({ unit: fc.constantFrom("a", "-", "4", "0", ".", "/", "x", "w", "o", "f", "2", "_") }),
        async (name) => {
          fc.pre(!known.has(`/letras/${name}`));

          expect(await get(`/letras/${name}`)).toMatchObject({ status: 404 });
        },
      ),
    );
  });
});
