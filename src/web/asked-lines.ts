import type { AskAbout } from "../core/reimbursement-asks.ts";
import { reimbursementProposalOf } from "../core/reimbursements.ts";
import { waits } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { senderNamesOf } from "./document-pages.ts";
import { formatDay } from "./format.ts";
import { icon } from "./markup.ts";
import { asksAboutDocument, reimbursementCode, reimbursementsOf } from "./reimbursements.ts";
import { proposalCode, reimbursementAddress, reviewAddress } from "./review-query.ts";
import { documentNamed } from "./review-questions.ts";

// What the chat asked of a document, in one line of Portuguese, on the question of the item read from it in A conferir
// and on the document's own page: that someone asked to be paid back for it, and, on its page, where that question is
// or how it was answered. A name comes from the records and goes through `escapeHtml`.

/**
 * Under the question of an item read from the document whose content is `hash`, when a current day of `records` asked
 * to be paid back for it (`asksAboutDocument`), the first: the line of that ask (`askedWords`), and that once the item is
 * registered the question of the reimbursement waits among Pedidos; nothing when none did.
 */
export function itemAskedLine(records: Records, hash: string): string {
  const [about] = asksAboutDocument(records, hash);
  return about === undefined
    ? ""
    : line(`${askedWords(records, about)} Depois de registrar, a pergunta do reembolso aparece em Pedidos.`);
}

/**
 * At the end of the messages of the page of the document whose content is `hash`, when a current day of `records` asked
 * to be paid back for it: while a reimbursement asked of it waits to be answered (`reimbursementsOf`), its line, the
 * words a link to its question; else the line of the first ask about it, followed, once a proposal of a reimbursement
 * asked of its item was made (`reimbursementProposalOf`), by how: while it waits again, the words are a link to it; once
 * confirmed, `Reembolso registrado.`, once rejected, `Você disse que não é reembolso.`, each with `Ver a decisão`, a link
 * to it. Nothing when no current day asked it.
 */
export function documentAskedLine(records: Records, hash: string): string {
  const ready = reimbursementsOf(records).find(({ document }) => document.hash === hash);
  if (ready !== undefined) {
    return line(
      `<a href="${reimbursementAddress(undefined, reimbursementCode(ready))}">${askedWords(records, ready)}</a>`,
    );
  }
  const [about] = asksAboutDocument(records, hash);
  if (about === undefined) {
    return "";
  }
  const proposal = about.item === undefined ? undefined : reimbursementProposalOf(records.proposals, about.item.id);
  const words = askedWords(records, about);
  if (proposal === undefined) {
    return line(words);
  }
  const address = reviewAddress(undefined, proposalCode(proposal));
  if (waits(proposal)) {
    return line(`<a href="${address}">${words}</a>`);
  }
  const how = proposal.state === "rejected" ? "Você disse que não é reembolso." : "Reembolso registrado.";
  return line(`${words} ${how} <a href="${address}">Ver a decisão</a>`);
}

/**
 * What the chat asked of a document, a sentence: `Na conversa: Joana pediu reembolso deste recibo em 19/10/2026.` when
 * one sender of the other side asked, named as the pages name a message's sender; `você pediu` when the owner asked; and
 * `pediram` when the messages that ask it are of more than one.
 */
function askedWords(records: Records, { asker, document, day }: AskAbout): string {
  const who =
    asker === undefined
      ? "pediram"
      : asker.side === "owner"
        ? "você pediu"
        : `${senderNamesOf(records)(asker.message)} pediu`;
  return `Na conversa: ${who} reembolso deste ${documentNamed(document)} em ${formatDay(day)}.`;
}

/** A line of what the chat asked, in the secondary look, with the chat's icon. */
function line(content: string): string {
  return `<p class="asked-line">${icon("chat")}<span>${content}</span></p>`;
}
