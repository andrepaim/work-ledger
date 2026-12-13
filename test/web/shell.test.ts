import { readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import type { Proposal, ProposalState } from "../../src/core/proposals.ts";
import { friday as demoFriday } from "../../src/demo/friday.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { ledgerOf, owed, weekMovements } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import { codeOf, contents, friday, gif, holding, jpeg, keys, pdf, png, proposedItem, walkTimeout } from "./support.ts";

// The records here are invented: the demonstration's Friday, whose ledger has a job, with the invented Friday's
// documents and the invented week at the bank beside it, so that every kind of page the application has is there.

/**
 * The demonstration's ledger, with an item of the kitchen read from the quote, for which the gravel's proposal waits,
 * the documents of the invented Friday and the invented week at the bank, together, with a payment of the gravel's
 * total near its date at the bank.
 */
const everything = (): Records => ({
  ...friday(),
  ledger: { ...demoFriday.ledger, bankEvidence: [], items: [...demoFriday.ledger.items, proposedItem(contents.quote)] },
  bank: bankOf([...weekMovements(), nearGravel()]),
});

/** The gravel's R$ 480,00, gone out on the Sunday, three days before the receipt's date. */
const nearGravel = () =>
  invented("near-gravel", { amount: centavos(480_00), direction: "out", date: "2026-01-11T15:00:00.000Z" });

const fridayFiles = () =>
  holding({ [contents.gravel]: png, [contents.quote]: pdf, [contents.proof]: gif, [contents.late]: jpeg });

/** The view of `business`, on the invented Saturday. */
const viewOf = (business: string | undefined): View => ({ business, file: fridayFiles(), today: "2026-01-10", keys });

/** The answer to a GET of `address`, a path and maybe a query, of `records`, in the view of `business` when one is named. */
const get = (address: string, records: Records = everything(), ...business: [string | undefined] | []) => {
  const [path = "", query = ""] = String(address.split("#")[0]).split(/(?=\?)/);
  return respond(records, viewOf(business.length === 0 ? "Empreiteiro" : business[0]), { method: "GET", path, query });
};

const iconOf = (strokes: string) =>
  `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${strokes}</svg>`;
const homeIcon = iconOf('<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>');
const reviewIcon = iconOf('<path d="M4 6h10M4 12h7M4 18h7"/><path d="m14 16 2.5 2.5L21 13"/>');
const peopleIcon = iconOf(
  '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/>' +
    '<path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.6c1.6.6 2.6 2 3 4.4"/>',
);
const agreementsIcon = iconOf(
  '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/>' +
    '<path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
);
const jobsIcon = iconOf(
  '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 3.5V5h6V3.5M8.5 10h7M8.5 13.5h7M8.5 17h4"/>',
);
const moneyIcon = iconOf(
  '<rect x="3" y="6.5" width="18" height="12" rx="2"/><path d="M3 10h18"/><path d="M16 14.5h2"/>',
);
const documentsIcon = iconOf(
  '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/>' +
    '<path d="M13.5 3.5V8h4.5M8.5 12h7M8.5 15.5h5"/>',
);
const sourcesIcon = iconOf(
  '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/>' +
    '<path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
);
const personIcon = iconOf('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>');
const lockIcon = iconOf(
  '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
);

type Screen =
  | "Hoje"
  | "A conferir"
  | "Pessoas"
  | "Combinados"
  | "Obras"
  | "Dinheiro"
  | "Documentos"
  | "Fontes"
  | "Perfil do negócio"
  | undefined;

/**
 * The navigation as every page carries it, `current` marked as the page's screen, A conferir with the count of what
 * waits, `waiting`, in its pill when anything does.
 */
function navigationOf(current: Screen, waiting = 1): string {
  const marked = (screen: Screen) => (screen === current ? ' aria-current="page"' : "");
  const count = waiting === 0 ? "" : `<span class="count"><span class="sr-only">, </span>${waiting}</span>`;
  return (
    `<nav aria-label="Principal"><ul class="nav"><li><a href="/"${marked("Hoje")}>${homeIcon}Hoje</a></li>` +
    `<li><a href="/conferir"${marked("A conferir")}>${reviewIcon}A conferir${count}</a></li>` +
    `<li><a href="/pessoas"${marked("Pessoas")}>${peopleIcon}Pessoas</a></li>` +
    `<li><a href="/combinados"${marked("Combinados")}>${agreementsIcon}Combinados</a></li>` +
    `<li><a href="/obras"${marked("Obras")}>${jobsIcon}Obras</a></li>` +
    `<li><a href="/dinheiro"${marked("Dinheiro")}>${moneyIcon}Dinheiro</a></li></ul>` +
    `<ul class="nav bottom"><li><a href="/documentos"${marked("Documentos")}>${documentsIcon}Documentos</a></li>` +
    `<li><a href="/fontes"${marked("Fontes")}>${sourcesIcon}Fontes</a></li>` +
    `<li><a href="/perfil"${marked("Perfil do negócio")}>${personIcon}Perfil do negócio</a></li></ul></nav>`
  );
}

const promise =
  `<footer class="promise">${lockIcon}<p>O app não envia mensagens pelo WhatsApp nem faz pagamentos. Suas decisões ficam neste computador.</p>` +
  "</footer>";

/** The screen a page belongs to, by its address. */
function screenOf(path: string): Screen {
  if (path === "/" || path.startsWith("/?")) {
    return "Hoje";
  }
  if (/^\/conferir([?/]|$)/.test(path)) {
    return "A conferir";
  }
  if (/^\/(pessoas|extrato)([?/]|$)/.test(path)) {
    return "Pessoas";
  }
  if (/^\/combinados([?/]|$)/.test(path)) {
    return "Combinados";
  }
  if (path === "/obras" || path.startsWith("/obras/")) {
    return "Obras";
  }
  if (path === "/dinheiro" || path.startsWith("/dinheiro?")) {
    return "Dinheiro";
  }
  if (path === "/fontes") return "Fontes";
  if (path === "/perfil" || path.startsWith("/perfil?")) {
    return "Perfil do negócio";
  }
  return path === "/documentos" || path.startsWith("/documentos/") ? "Documentos" : undefined;
}

/** Every address of a page a page links to, its entities read back, in the order first found. */
function pageLinksIn(page: string): readonly string[] {
  return [...page.matchAll(/ href="(\/[^"]*)"/g)]
    .map((match) => String(match[1]).replaceAll("&amp;", "&"))
    .filter((path) =>
      /^\/(\?|$)|^\/(extrato|combinados|obras|documentos|conferir|pessoas)(\/|$)|^\/(combinados|dinheiro|conferir|pessoas|fontes|perfil)(\?|$)/.test(
        path,
      ),
    );
}

/** Every page reached from the home page by following the links of the pages, each once, with its body. */
async function crawl(records: Records): Promise<ReadonlyMap<string, string>> {
  const pages = new Map<string, string>();
  const waiting = ["/"];
  for (let path = waiting.shift(); path !== undefined; path = waiting.shift()) {
    if (!pages.has(path)) {
      const body = String((await get(path, records)).body);
      pages.set(path, body);
      waiting.push(...pageLinksIn(body));
    }
  }
  return pages;
}

/**
 * Checks that `page` carries the shell, with `screen` marked as its own, the rail naming `business` and A conferir
 * counting `waiting`.
 */
function expectShell(page: string, screen: Screen, business: string | undefined, waiting = 1): void {
  expect(page).toMatch(/^<!doctype html>\n<html lang="pt-BR"><head>/);
  expect(page).toMatch(/<title>[^<]* · Work Ledger<\/title>/);
  expect(page).toContain(
    '</head><body><a class="skip" href="#conteudo">Pular para o conteúdo</a><header class="rail">',
  );
  expect(page).toContain(
    '<header class="rail"><div class="brand"><p class="product"><a href="/">Work Ledger</a></p>' +
      `${business === undefined ? "" : `<p class="business">${business}</p>`}</div>` +
      '<form role="search" method="post" action="/buscar" autocomplete="off">' +
      '<input type="search" name="termo" value="" aria-label="Buscar por nome ou valor, ou perguntar" placeholder="Buscar ou perguntar…" maxlength="200">' +
      '<button type="submit" aria-label="Buscar">' +
      iconOf('<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/>') +
      '</button><button type="submit" formaction="/pergunta" aria-label="Perguntar" title="Perguntar">?</button></form>' +
      navigationOf(screen, waiting) +
      "</header>" +
      '<main id="conteudo">',
  );
  expect(page.split('aria-current="page"').length - 1).toBe(screen === undefined ? 0 : 1);
  expect(page).toMatch(new RegExp(`</main>${promise}</body></html>\\n$`));
}

/**
 * The keys of the entries of nobody's of the invented records: the contractor in the chat, the depot by its CNPJ in the
 * documents, and the client by their name, in the documents and at the bank.
 */
const contractor = 'n:{"kind":"chat-sender","source":"wacli","value":"5500000000001@s.whatsapp.net"}';
const depot = 'n:{"kind":"tax-number","value":"00000000000000"}';
const client = 'n:{"kind":"name","value":"cliente inventado"}';

const unknown = [
  "/nada",
  `/obras/${codeOf("banheiro")}`,
  "/obras/Reforma%20da%20cozinha",
  "/documentos/nada",
  "/arquivos/nada",
  "/letras/nada.woff2",
  "/obras/",
  "/combinados/nada",
  "/extrato/nada",
  "/conferir/nada",
  "/conferir/",
  "/conferir/%E0%A4%A",
  "/pessoas/nada",
  "/pessoas/",
  "/pessoas/%E0%A4%A",
  `/pessoas/${codeOf('n:{"kind":"name","value":"ninguem"}')}`,
  `/pessoas/${encodeURIComponent(depot)}`,
  `/conferir/item-proposal%3A${contents.gravel}`,
];

describe("accept-shell-on-every-page: every page carries the navigation, marks its own screen, says nothing is sent or paid, and lets one skip to its content", () => {
  it(
    "reaches every page there is from the home page, following its links, the documents' sections from the money page's",
    async () => {
      const pages = await crawl(everything());

      expect(pages.get("/dinheiro?periodo=total")).toContain(
        `<span class="near">Parece com: <a href="/documentos/${contents.late}#no-banco">Comprovante de pagamento de ` +
          `14/01/2026</a>, <a href="/documentos/${contents.gravel}#no-banco">Recibo de 14/01/2026</a></span>`,
      );
      expect([...pages.keys()].toSorted()).toEqual(
        [
          "/",
          ...["dia", "semana", "15dias", "mes", "total", "outro"].map((period) => `/?periodo=${period}`),
          "/documentos",
          "/fontes",
          "/perfil",
          "/combinados",
          "/combinados?lado=pagar",
          "/combinados?novo=1",
          ...["brita", "areia", "etapa-1", "cimento", "instalacao-eletrica"].map((id) => `/combinados/${codeOf(id)}`),
          "/obras",
          `/obras/${codeOf("Reforma da cozinha")}`,
          `/obras/${codeOf("cozinha")}`,
          "/pessoas",
          ...["conversa", "documentos", "banco"].map((filter) => `/pessoas?mostrar=${filter}`),
          `/pessoas/${codeOf(depot)}`,
          ...[
            "",
            "?periodo=dia",
            "?periodo=semana",
            "?periodo=15dias",
            "?periodo=mes",
            "?periodo=total",
            "?periodo=outro",
          ].flatMap((period) => [contractor, client].map((key) => `/pessoas/${codeOf(key)}${period}`)),
          ...[contents.gravel, contents.sand, contents.quote, contents.proof, contents.late].map(
            (hash) => `/documentos/${hash}`,
          ),
          ...[contents.gravel, contents.late].map((hash) => `/documentos/${hash}#no-banco`),
          "/conferir",
          "/conferir?tipo=itens",
          `/conferir/${codeOf(`item-proposal:${contents.gravel}`)}`,
          `/conferir/${codeOf(`item-proposal:${contents.gravel}`)}?tipo=itens`,
          "/dinheiro",
          ...["dia", "semana", "15dias", "mes", "total", "outro"].flatMap((period) =>
            [
              "",
              "&filtro=sem-explicacao",
              "&filtro=sugeridos",
              "&filtro=entradas",
              "&filtro=saidas",
              "&filtro=suas-contas",
              "&filtro=cartao",
              "&lado=receber",
              "&lado=pagar",
            ].map((filter) => `/dinheiro?periodo=${period}${filter}`),
          ),
        ].toSorted(),
      );
    },
    walkTimeout,
  );

  it(
    "puts every page reached in the shell, with the screen it belongs to marked as current and no other",
    async () => {
      for (const [path, page] of await crawl(everything())) {
        expectShell(page, screenOf(path), "Empreiteiro");
      }
    },
    walkTimeout,
  );

  it.each(["?de=2026-01-05&ate=2026-01-11&filtro=cartao", "?de=2026-01-11&ate=2026-01-05", "?periodo=nada&x=1"])(
    "puts the money page for %s in the shell, with Dinheiro marked as current",
    async (query) => {
      expectShell(String((await get(`/dinheiro${query}`)).body), "Dinheiro", "Empreiteiro");
    },
  );

  it.each(unknown)(
    "puts the page for an address it does not know, %s, in the shell, with no screen marked",
    async (path) => {
      const answer = await get(path);

      expect(answer.status).toBe(404);
      expectShell(String(answer.body), undefined, "Empreiteiro");
    },
  );

  it("leaves the business out of the rail when none is named, and the pages are still in the shell", async () => {
    for (const path of [
      "/",
      "/conferir",
      "/pessoas",
      "/combinados",
      "/obras",
      "/dinheiro",
      "/documentos",
      `/documentos/${contents.gravel}`,
      "/perfil",
      "/perfil?feito=salvo",
      "/nada",
    ]) {
      const page = String((await get(path, everything(), undefined)).body);

      expectShell(page, screenOf(path), undefined);
      expect(page).not.toContain('class="business"');
    }
  });

  it("titles each page with what it shows, then the product's name", async () => {
    const titleOf = async (path: string) => /<title>(.*)<\/title>/.exec(String((await get(path)).body))?.[1];

    expect(await titleOf("/")).toBe("Hoje · Work Ledger");
    expect(await titleOf("/conferir?tipo=pessoas")).toBe("A conferir · Work Ledger");
    expect(await titleOf(`/conferir/${codeOf(`item-proposal:${contents.gravel}`)}`)).toBe("A conferir · Work Ledger");
    expect(await titleOf("/?periodo=outro")).toBe("Hoje · Work Ledger");
    expect(await titleOf("/pessoas?mostrar=conversa")).toBe("Pessoas · Work Ledger");
    expect(await titleOf(`/pessoas/${codeOf(depot)}`)).toBe("Depósito Exemplo Ltda · Work Ledger");
    expect(await titleOf("/combinados")).toBe("Combinados · Work Ledger");
    expect(await titleOf("/obras")).toBe("Obras · Work Ledger");
    expect(await titleOf(`/obras/${codeOf("Reforma da cozinha")}`)).toBe("Reforma da cozinha · Work Ledger");
    expect(await titleOf("/dinheiro?periodo=total")).toBe("Dinheiro · Work Ledger");
    expect(await titleOf("/documentos")).toBe("Documentos · Work Ledger");
    expect(await titleOf(`/documentos/${contents.sand}`)).toBe("Leitura falhou · Work Ledger");
    expect(await titleOf("/perfil")).toBe("Perfil do negócio · Work Ledger");
    expect(await titleOf("/nada")).toBe("Página não encontrada · Work Ledger");
  });

  it("names any business and shows any job as text, in the rail and on the pages, leaving the markup as it is", async () => {
    const someText = fc
      .string({ unit: fc.constantFrom("<", ">", "&", '"', "'", "/", "=", " ", "%", "a", "é"), minLength: 1 })
      .filter((text) => text.trim() !== "");
    const asText = (text: string) =>
      text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
    /** The tags of a page, the address of a job's summary, which holds the code of the job's name, made one. */
    const tagsOf = (page: string) =>
      page.replace(/ href="\/obras\/[0-9a-f]{32}"/g, ' href="/obras/…"').match(/<[^>]*>/g);
    const pagesOf = async (business: string, job: string) => {
      const records = { ...emptyRecords, ledger: ledgerOf([], [owed("stage", 10, { job })]) };
      const paths = ["/", `/obras/${codeOf(job)}`, "/dinheiro", "/documentos", "/nada", "/obras"];
      return Promise.all(paths.map(async (path) => String((await get(path, records, business)).body)));
    };
    const neutral = await pagesOf("x", "y");

    await fc.assert(
      fc.asyncProperty(someText, someText, async (business, job) => {
        const pages = await pagesOf(business, job);

        expect(pages.map(tagsOf)).toEqual(neutral.map(tagsOf));
        for (const page of pages) {
          expect(page).toContain(`<p class="business">${asText(business)}</p>`);
        }
        expect(pages[1]).toContain(`<title>${asText(job)} · Work Ledger</title>`);
      }),
    );
  });
});

describe("accept-review-queue: the navigation counts on every page what waits for a decision, with no pill at zero", () => {
  /** The records of `everything`, with the proposal of the gravel's item in `state` and `more` suggested beside it. */
  const waitingAs = (state: ProposalState, more: number): Records => {
    const [gravel] = everything().proposals as [Proposal];
    const others = Array.from({ length: more }, (_, index) => ({ ...gravel, id: `other-${index}` }));
    return { ...everything(), proposals: [{ ...gravel, state }, ...others] };
  };

  it.each<[ProposalState, number, number]>([
    ["confirmed", 0, 0],
    ["rejected", 0, 0],
    ["corrected", 0, 0],
    ["pending", 0, 1],
    ["suggested", 11, 12],
  ])(
    "gives A conferir, with the gravel's proposal %s and %i more waiting, the count %i on every page",
    async (state, more, waiting) => {
      const records = waitingAs(state, more);
      for (const [path, page] of await crawl(records)) {
        expectShell(page, screenOf(path), "Empreiteiro", waiting);
      }
      expectShell(String((await get("/nada", records)).body), undefined, "Empreiteiro", waiting);
    },
    walkTimeout,
  );
});

describe("the visual system: the stylesheet keeps the rules the pages rely on", () => {
  const sheet = async () => String((await get("/estilo.css")).body);

  it("holds the design's tokens exactly as docs/interface.md gives them", async () => {
    const design = readFileSync(new URL("../../docs/interface.md", import.meta.url), "utf8");
    const tokens = /```css\n([\s\S]*?)```/.exec(design)?.[1] ?? "no tokens in the design";

    expect(await sheet()).toContain(`\n${tokens}`);
  });

  it("shows the skip link only while it has the focus, and marks every focused element with the accent", async () => {
    const rules = await sheet();

    expect(rules).toMatch(/\n\.skip \{\s*position: absolute; top: 8px; left: 8px;/);
    expect(rules).toMatch(/\n\.skip:not\(:focus\) \{ width: 1px; height: 1px; [^}]*clip-path: inset\(50%\);/);
    expect(rules).toContain("\n:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }");
  });

  it("asks for no motion when the person asks for none", async () => {
    expect(await sheet()).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ transition-duration: 0ms !important;/,
    );
  });

  it("marks the current screen of the navigation with the accent, and keeps the rail at 240 px", async () => {
    const rules = await sheet();

    expect(rules).toContain('\n.nav a[aria-current="page"] { background: var(--accent-soft); color: var(--accent);');
    expect(rules).toMatch(/\n\.rail \{\s*position: fixed; [^}]*width: var\(--rail-w\);/);
    expect(rules).toContain("--rail-w: 240px;");
  });

  it("draws sheets white with a hairline and a 10 px radius, rows of links with a hover and a focus", async () => {
    const rules = await sheet();

    expect(rules).toContain(
      "\n.sheet { background: var(--sheet); border: 1px solid var(--rule); border-radius: var(--r-sheet);",
    );
    expect(rules).toContain("--r-sheet: 10px;");
    expect(rules).toContain("\ntr.link:hover td { background: var(--sheet-2); }");
    expect(rules).toContain("\ntr.link:focus-within td { background: var(--accent-soft); }");
  });

  it("writes amounts in the monospaced face with tabular figures, never wrapping", async () => {
    expect(await sheet()).toContain(
      "\n.amt { font-family: var(--font-num); font-variant-numeric: tabular-nums; font-weight: 500; white-space: nowrap;",
    );
  });

  it("puts the file beside its reading, quoting each excerpt in the monospaced face", async () => {
    const rules = await sheet();

    expect(rules).toContain("\n.beside { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);");
    expect(rules).toMatch(/\n\.excerpt \{[^}]*border-left: 2px solid var\(--doc-edge\);[^}]*var\(--font-num\)/);
  });

  it("marks the current period and filter of the money page with the accent's soft fill, and draws the No banco badge in the ink on a quiet fill", async () => {
    const rules = await sheet();

    expect(rules).toContain(
      '\n.seg a[aria-current="true"] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }',
    );
    expect(rules).toContain(
      '\n.chips a[aria-current="true"] { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }',
    );
    expect(rules).toContain(
      "\n.badge.bank { background: var(--sheet-2); color: var(--ink); border: 1px solid var(--rule); }",
    );
    expect(rules).toContain("\n.badge.bank circle { fill: currentColor; stroke: none; }");
    expect(rules).toContain("\n.muted, td.own, td.own .amt { color: var(--ink-2); }");
  });

  it("keeps the money table's columns wide above a phone, and on a phone stacks its figures and draws each row as a stack, its head out of sight but read", async () => {
    const rules = await sheet();
    const phone = /@media \(max-width: 600px\) \{([\s\S]*?)\n\}/.exec(rules)?.[1] ?? "";

    expect(rules).toContain("\n.sheet.table { padding: 0; overflow-x: auto; }");
    expect(rules).toContain("\ntable.money { min-width: 900px; }");
    expect(rules).toContain("\ntable.money .word { display: none; }");
    expect(rules).toContain(
      "\n.figures.two { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: 16px; }",
    );
    expect(phone).toContain(".figures.two { grid-template-columns: minmax(0, 1fr); gap: 12px; }");
    expect(phone).toContain("table.money, table.money tbody, table.money tfoot { display: block; min-width: 0; }");
    expect(phone).toMatch(/table\.money thead \{[^}]*clip-path: inset\(50%\);/);
    expect(phone).toMatch(/table\.money tbody tr \{[^}]*display: grid;/);
    expect(phone).toContain("table.money td:empty { display: none; }");
    expect(phone).toContain("table.money td.num { grid-area: amount; white-space: nowrap; text-align: right; }");
    expect(phone).toContain("table.money .word { display: inline; font-weight: 400; color: var(--ink-2); }");
  });

  it("puts the money page's title beside its period control, the control, the range and the form stacked at the right, and all under the title on a phone", async () => {
    const rules = await sheet();
    const phone = /@media \(max-width: 600px\) \{([\s\S]*?)\n\}/.exec(rules)?.[1] ?? "";

    expect(rules).toContain(
      "\n.head.has-period { display: grid; grid-template-columns: auto auto; justify-content: space-between; align-items: start; }",
    );
    expect(rules).toContain("\n.period { display: grid; justify-items: end; gap: 8px; }");
    expect(phone).toContain(".head.has-period { grid-template-columns: minmax(0, 1fr); }");
    expect(phone).toContain(".period { justify-items: start; }");
  });

  it("keeps progress visible beside the amounts and stacks agreements on narrow screens", async () => {
    const rules = await sheet();
    expect(rules).toContain(".deals progress, .deal-state progress {");
    expect(rules).toContain("@media (max-width: 1099px) {\n  table.deals, table.deals tbody { display: block; }");
  });

  it("draws Hoje's figures as sheets that are links, with a hover and a focus, and its two columns as one below 1100 px", async () => {
    const rules = await sheet();
    const below = /@media \(max-width: 1099px\) \{([\s\S]*?)\n\}/.exec(rules)?.[1] ?? "";

    expect(rules).toMatch(/\n\.figure-link \{\s*display: flex; flex-direction: column;[^}]*text-decoration: none;/);
    expect(rules).toContain(
      "\n.figure-link:hover { border-color: var(--rule-strong); background: color-mix(in srgb, var(--sheet) 70%, var(--sheet-2)); }",
    );
    expect(rules).toContain("\n.figure-link:focus-visible { border-color: var(--accent); }");
    expect(rules).toContain(
      "\n.cols { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; margin-top: 24px; }",
    );
    expect(below).toContain(".cols { grid-template-columns: minmax(0, 1fr); }");
    expect(rules).toContain("\n.sheet .sheet-head h2 { margin: 0; font-size: 15px; color: var(--ink); }");
    expect(rules).toContain("\n.kinds li > a:hover { background: var(--sheet-2); }");
    expect(rules).toContain("\n.sources li > a:hover { background: var(--sheet-2); }");
  });

  it("puts Hoje's head in one column wherever its day in words and the period control on one row do not fit side by side", async () => {
    const rules = await sheet();
    const head = /@media \(max-width: 723px\), \(min-width: 900px\) and \(max-width: 979px\) \{([\s\S]*?)\n\}/.exec(
      rules,
    )?.[1];

    expect(rules).toContain("\n.head.has-period:has(> .title) { grid-template-columns: max-content auto; }\n@media");
    expect(head).toBe(
      "\n  .head.has-period:has(> .title) { grid-template-columns: minmax(0, 1fr); }" +
        "\n  .head.has-period:has(> .title) .period { justify-items: start; }" +
        "\n  .head.has-period:has(> .title) .dates { justify-content: flex-start; }",
    );
    expect(rules).toMatch(/\n\.seg a \{[^}]*white-space: nowrap;/);
  });

  it("keeps the search label and last navigation link clear on a short desktop", async () => {
    const rules = await sheet();
    expect(rules).toContain(".rail input::placeholder { color: var(--ink-2); font-size: 12px; }");
    expect(rules).toContain(".rail { bottom: 106px; padding-bottom: 8px; }");
    expect(rules).toContain(".promise { height: 106px; overflow-y: auto; }");
  });

  it("turns the rail into a bar at the top below 900 px, its navigation scrolling sideways, the promise at the foot", async () => {
    const narrow = /@media \(max-width: 899px\) \{([\s\S]*?)\n\}/.exec(await sheet())?.[1] ?? "";

    expect(narrow).toContain('nav[aria-label="Principal"] { flex-direction: row;');
    expect(narrow).toMatch(/nav\[aria-label="Principal"\] \{[^}]*overflow-x: auto;/);
    expect(narrow).toContain(".promise { position: static;");
    expect(narrow).toContain(".beside, .figures { grid-template-columns: minmax(0, 1fr); }");
  });

  it("leaves the product's name out of the bar on a phone, Hoje linking where it did, the business cut short, the navigation tighter and Documentos its icon", async () => {
    const rules = await sheet();
    const phone = /@media \(max-width: 600px\) \{([\s\S]*?)\n\}/.exec(rules)?.[1] ?? "";
    const narrow = /@media \(max-width: 899px\) \{([\s\S]*?)\n\}/.exec(rules)?.[1] ?? "";

    expect(phone).toContain("\n  .rail { padding: 4px 8px; }");
    expect(phone).toContain("\n  .product { display: none; }");
    expect(phone).toContain("\n  .brand { flex: 0 1 auto; min-width: 0; max-width: 30%; }");
    expect(phone).toContain('\n  nav[aria-label="Principal"] { flex: 1 1 auto; padding: 4px 0; }');
    expect(phone).toContain("\n  .nav a { gap: 6px; padding: 0 8px; }");
    expect(phone).toContain("\n  .nav.bottom a { gap: 0; font-size: 0; }");
    expect(`${narrow}${rules.replace(phone, "")}`).not.toMatch(/\.product \{ display: none/);
  });
});
