import { readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { friday as demoFriday } from "../../src/demo/friday.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { ledgerOf, owed } from "../core/support.ts";
import { contents, friday, gif, holding, jpeg, pdf, png } from "./support.ts";

// The records here are invented: the demonstration's Friday, whose ledger has a job, with the invented Friday's
// documents beside it, so that every kind of page the application has is there.

/** The demonstration's ledger and the documents of the invented Friday, together. */
const everything = (): Records => ({ ...friday(), ledger: demoFriday.ledger });

const fridayFiles = () =>
  holding({ [contents.gravel]: png, [contents.quote]: pdf, [contents.proof]: gif, [contents.late]: jpeg });

const viewOf = (business: string | undefined): View => ({ business, file: fridayFiles() });

/** The answer to a GET of `path` of `records`, in the view of `business` when one is named. */
const get = (path: string, records: Records = everything(), ...business: [string | undefined] | []) =>
  respond(records, viewOf(business.length === 0 ? "Empreiteiro" : business[0]), { method: "GET", path });

const iconOf = (strokes: string) =>
  `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${strokes}</svg>`;
const jobsIcon = iconOf(
  '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 3.5V5h6V3.5M8.5 10h7M8.5 13.5h7M8.5 17h4"/>',
);
const documentsIcon = iconOf(
  '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/>' +
    '<path d="M13.5 3.5V8h4.5M8.5 12h7M8.5 15.5h5"/>',
);
const lockIcon = iconOf(
  '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
);

type Screen = "Obras" | "Documentos" | undefined;

/** The navigation as every page carries it, `current` marked as the page's screen. */
function navigationOf(current: Screen): string {
  const marked = (screen: Screen) => (screen === current ? ' aria-current="page"' : "");
  return (
    `<nav aria-label="Principal"><ul class="nav"><li><a href="/"${marked("Obras")}>${jobsIcon}Obras</a></li></ul>` +
    `<ul class="nav bottom"><li><a href="/documentos"${marked("Documentos")}>${documentsIcon}Documentos</a></li>` +
    "</ul></nav>"
  );
}

const promise = `<footer class="promise">${lockIcon}<p>Só leitura: nada é enviado nem pago por aqui.</p></footer>`;

/** The screen a page belongs to, by its address. */
function screenOf(path: string): Screen {
  if (path === "/" || path.startsWith("/obras/")) {
    return "Obras";
  }
  return path === "/documentos" || path.startsWith("/documentos/") ? "Documentos" : undefined;
}

/** Every address of a page a page links to, in the order first found. */
function pageLinksIn(page: string): readonly string[] {
  return [...page.matchAll(/ href="(\/[^"]*)"/g)]
    .map((match) => String(match[1]))
    .filter((path) => path === "/" || /^\/(obras|documentos)(\/|$)/.test(path));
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

/** Checks that `page` carries the shell, with `screen` marked as its own and the rail naming `business`. */
function expectShell(page: string, screen: Screen, business: string | undefined): void {
  expect(page).toMatch(/^<!doctype html>\n<html lang="pt-BR"><head>/);
  expect(page).toMatch(/<title>[^<]* · Work Ledger<\/title>/);
  expect(page).toContain(
    '</head><body><a class="skip" href="#conteudo">Pular para o conteúdo</a><header class="rail">',
  );
  expect(page).toContain(
    '<header class="rail"><div class="brand"><p class="product"><a href="/">Work Ledger</a></p>' +
      `${business === undefined ? "" : `<p class="business">${business}</p>`}</div>${navigationOf(screen)}</header>` +
      '<main id="conteudo">',
  );
  expect(page.split("aria-current").length - 1).toBe(screen === undefined ? 0 : 1);
  expect(page).toMatch(new RegExp(`</main>${promise}</body></html>\\n$`));
}

const unknown = ["/nada", "/obras/banheiro", "/documentos/nada", "/arquivos/nada", "/letras/nada.woff2", "/obras"];

describe("accept-shell-on-every-page: every page carries the navigation, marks its own screen, says nothing is sent or paid, and lets one skip to its content", () => {
  it("reaches every page there is from the home page, following its links", async () => {
    const pages = await crawl(everything());

    expect([...pages.keys()].toSorted()).toEqual(
      [
        "/",
        "/documentos",
        "/obras/Reforma%20da%20cozinha",
        ...[contents.gravel, contents.sand, contents.quote, contents.proof, contents.late].map(
          (hash) => `/documentos/${hash}`,
        ),
      ].toSorted(),
    );
  });

  it("puts every page reached in the shell, with the screen it belongs to marked as current and no other", async () => {
    for (const [path, page] of await crawl(everything())) {
      expectShell(page, screenOf(path), "Empreiteiro");
    }
  });

  it.each(unknown)(
    "puts the page for an address it does not know, %s, in the shell, with no screen marked",
    async (path) => {
      const answer = await get(path);

      expect(answer.status).toBe(404);
      expectShell(String(answer.body), undefined, "Empreiteiro");
    },
  );

  it("leaves the business out of the rail when none is named, and the pages are still in the shell", async () => {
    for (const path of ["/", "/documentos", `/documentos/${contents.gravel}`, "/nada"]) {
      const page = String((await get(path, everything(), undefined)).body);

      expectShell(page, screenOf(path), undefined);
      expect(page).not.toContain('class="business"');
    }
  });

  it("titles each page with what it shows, then the product's name", async () => {
    const titleOf = async (path: string) => /<title>(.*)<\/title>/.exec(String((await get(path)).body))?.[1];

    expect(await titleOf("/")).toBe("Obras · Work Ledger");
    expect(await titleOf("/obras/Reforma%20da%20cozinha")).toBe("Reforma da cozinha · Work Ledger");
    expect(await titleOf("/documentos")).toBe("Documentos · Work Ledger");
    expect(await titleOf(`/documentos/${contents.sand}`)).toBe("Leitura falhou · Work Ledger");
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
    /** The tags of a page, the address of a job's summary, which holds the job, made one. */
    const tagsOf = (page: string) => page.replace(/ href="\/obras\/[^"]*"/g, ' href="/obras/…"').match(/<[^>]*>/g);
    const pagesOf = async (business: string, job: string) => {
      const records = { ...emptyRecords, ledger: ledgerOf([], [owed("stage", 10, { job })]) };
      const paths = ["/", `/obras/${encodeURIComponent(job)}`, "/documentos", "/nada"];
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

  it("turns the rail into a bar at the top below 900 px, its navigation scrolling sideways, the promise at the foot", async () => {
    const narrow = /@media \(max-width: 899px\) \{([\s\S]*?)\n\}/.exec(await sheet())?.[1] ?? "";

    expect(narrow).toContain('nav[aria-label="Principal"] { flex-direction: row;');
    expect(narrow).toMatch(/nav\[aria-label="Principal"\] \{[^}]*overflow-x: auto;/);
    expect(narrow).toContain(".promise { position: static;");
    expect(narrow).toContain(".beside, .figures { grid-template-columns: minmax(0, 1fr); }");
  });
});
