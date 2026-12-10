import { escapeHtml, type Icon, icon } from "./markup.ts";

// The frame every page sits in: a rail with the product's name, the business, the navigation and the promise that
// nothing is sent or paid from here; below 900 px, a bar at the top, the promise at the foot. No script.

type Item = { readonly screen: string; readonly label: string; readonly path: string; readonly icon: Icon };

/**
 * The screens there are, in the order of the navigation: the main group, then the group at the bottom. A later slice
 * adds a screen here, and nowhere else in the shell.
 */
function navigation() {
  return {
    main: [
      { screen: "home", label: "Hoje", path: "/", icon: "home" },
      { screen: "jobs", label: "Obras", path: "/obras", icon: "jobs" },
      { screen: "money", label: "Dinheiro", path: "/dinheiro", icon: "money" },
    ],
    bottom: [{ screen: "documents", label: "Documentos", path: "/documentos", icon: "documents" }],
  } as const satisfies Readonly<Record<"main" | "bottom", readonly Item[]>>;
}

type Navigation = ReturnType<typeof navigation>;

/** A screen of the navigation, which a page names as the one it belongs to. */
export type Screen = Navigation[keyof Navigation][number]["screen"];

/** What a page holds: its title, the screen it belongs to, if any, and its content. */
export type Page = { readonly title: string; readonly screen: Screen | undefined; readonly content: string };

/**
 * `page` as a whole document, inside the shell: the navigation marks the screen it belongs to, and the rail names
 * `business`, when one is named, as text.
 */
export function shell(page: Page, business: string | undefined): string {
  const { main, bottom } = navigation();
  const items = (group: readonly Item[]) => group.reduce((list, item) => list + itemOf(item, page.screen), "");
  return (
    `<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(page.title)} · Work Ledger</title><link rel="stylesheet" href="/estilo.css"></head>` +
    '<body><a class="skip" href="#conteudo">Pular para o conteúdo</a>' +
    '<header class="rail"><div class="brand"><p class="product"><a href="/">Work Ledger</a></p>' +
    `${businessOf(business)}</div>` +
    `<nav aria-label="Principal"><ul class="nav">${items(main)}</ul>` +
    `<ul class="nav bottom">${items(bottom)}</ul></nav></header>` +
    `<main id="conteudo">${page.content}</main>` +
    `<footer class="promise">${icon("lock")}<p>Só leitura: nada é enviado nem pago por aqui.</p></footer>` +
    "</body></html>\n"
  );
}

function businessOf(business: string | undefined): string {
  return business === undefined ? "" : `<p class="business">${escapeHtml(business)}</p>`;
}

function itemOf(item: Item, current: Screen | undefined): string {
  const marked = item.screen === current ? ' aria-current="page"' : "";
  return `<li><a href="${item.path}"${marked}>${icon(item.icon)}${item.label}</a></li>`;
}
