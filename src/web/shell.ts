import { capitalised, type WorkWord } from "../core/profile.ts";
import { escapeHtml, type Icon, icon } from "./markup.ts";

// The frame every page sits in: a rail with the product's name, the business, the navigation and the promise that
// nothing is sent or paid from here and the owner's decisions stay on this machine; below 900 px, a bar at the top, the
// promise at the foot. No script. The shell is told what to show; it reads no record.

type Item = { readonly screen: string; readonly label: string; readonly path: string; readonly icon: Icon };

/**
 * The screens there are, in the order of the navigation: the main group, then the group at the bottom. The jobs are
 * named by what the business calls a piece of work, `work`, many of it, as a title writes it: `Obras`, `Encomendas`. A
 * later slice adds a screen here, and nowhere else in the shell.
 */
function navigation(work: WorkWord, agenda: boolean) {
  return {
    main: [
      { screen: "home", label: "Hoje", path: "/", icon: "home" },
      { screen: "review", label: "A conferir", path: "/conferir", icon: "review" },
      { screen: "people", label: "Pessoas", path: "/pessoas", icon: "people" },
      { screen: "agreements", label: "Combinados", path: "/combinados", icon: "link" },
      { screen: "jobs", label: capitalised(work.plural), path: "/obras", icon: "jobs" },
      { screen: "money", label: "Dinheiro", path: "/dinheiro", icon: "money" },
      ...(agenda ? [{ screen: "agenda", label: "Agenda", path: "/agenda", icon: "agenda" } as const] : []),
    ],
    bottom: [
      { screen: "documents", label: "Documentos", path: "/documentos", icon: "documents" },
      { screen: "sources", label: "Fontes", path: "/fontes", icon: "link" },
      { screen: "profile", label: "Perfil do negócio", path: "/perfil", icon: "person" },
    ],
  } as const satisfies Readonly<Record<"main" | "bottom", readonly Item[]>>;
}

type Navigation = ReturnType<typeof navigation>;

/** A screen of the navigation, which a page names as the one it belongs to. */
export type Screen = Navigation[keyof Navigation][number]["screen"];

/** What a page holds: its title, the screen it belongs to, if any, and its content. */
export type Page = {
  readonly title: string;
  readonly screen: Screen | undefined;
  readonly search?: string;
  readonly content: string;
};

/**
 * What the shell shows around every page: the business, when one is named, how many decisions wait for the owner, and
 * what the business calls a piece of work.
 */
export type Frame = {
  readonly business: string | undefined;
  readonly waiting: number;
  readonly work: WorkWord;
  readonly agenda?: boolean;
};

/**
 * `page` as a whole document, inside the shell: the navigation marks the screen it belongs to and gives A conferir the
 * count of what waits, when anything does, and the rail names the business, when one is named, as text.
 */
export function shell(page: Page, { business, waiting, work, agenda = false }: Frame): string {
  const { main, bottom } = navigation(work, agenda);
  const items = (group: readonly Item[]) => group.reduce((list, item) => list + itemOf(item, page.screen, waiting), "");
  return (
    `<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(page.title)} · Work Ledger</title><link rel="stylesheet" href="/estilo.css"></head>` +
    '<body><a class="skip" href="#conteudo">Pular para o conteúdo</a>' +
    '<header class="rail"><div class="brand"><p class="product"><a href="/">Work Ledger</a></p>' +
    `${businessOf(business)}</div>` +
    searchForm(page.search ?? "") +
    `<nav aria-label="Principal"><ul class="nav">${items(main)}</ul>` +
    `<ul class="nav bottom">${items(bottom)}</ul></nav></header>` +
    `<main id="conteudo">${page.content}</main>` +
    `<footer class="promise">${icon("lock")}<p>O app não envia mensagens pelo WhatsApp nem faz pagamentos. Suas decisões ficam neste ` +
    "computador.</p></footer>" +
    "</body></html>\n"
  );
}

function businessOf(business: string | undefined): string {
  return business === undefined ? "" : `<p class="business">${escapeHtml(business)}</p>`;
}

/**
 * A screen of the navigation, marked when it is the current one; A conferir with the count of what waits in a pill,
 * read aloud after a pause, and none at zero.
 */
function itemOf(item: Item, current: Screen | undefined, waiting: number): string {
  const marked = item.screen === current ? ' aria-current="page"' : "";
  const count =
    item.screen === "review" && waiting > 0
      ? `<span class="count"><span class="sr-only">, </span>${waiting}</span>`
      : "";
  return `<li><a href="${item.path}"${marked}>${icon(item.icon)}${item.label}${count}</a></li>`;
}

export const searchPath = "/buscar";
export const questionPath = "/pergunta";

/** A read-only POST to keep names and amounts out of addresses. */
function searchForm(text: string): string {
  return (
    `<form role="search" method="post" action="${searchPath}" autocomplete="off">` +
    `<input type="search" name="termo" value="${escapeHtml(text)}" aria-label="Buscar por nome ou valor, ou perguntar" placeholder="Buscar ou perguntar…" maxlength="200">` +
    '<button type="submit" aria-label="Buscar"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg></button>' +
    `<button type="submit" formaction="${questionPath}" aria-label="Perguntar" title="Perguntar">?</button></form>`
  );
}
