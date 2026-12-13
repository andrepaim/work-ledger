import type { AskKind } from "../core/asks.ts";
import type { Attachment } from "../core/conversation.ts";
import { questionOf } from "../core/review.ts";
import type { Annotation, Stream, StreamLink, StreamMessage } from "../core/stream.ts";
import { waits } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { agreementToldCode } from "./agreements-told.ts";
import { documentPath } from "./document-bank.ts";
import { labelOf, type Senders, sendersOf } from "./document-pages.ts";
import { formatDay, formatTime } from "./format.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { type Aside, moneyTable } from "./money-page.ts";
import { toldCode } from "./notices.ts";
import { reimbursementCode } from "./reimbursements.ts";
import { answeredDone } from "./review-page.ts";
import { agreementAddress, proposalCode, reimbursementAddress, reviewAddress, toldAddress } from "./review-query.ts";

const media: Readonly<Record<Attachment["kind"], string>> = {
  audio: "Áudio",
  image: "Imagem",
  document: "Documento",
  video: "Vídeo",
  other: "Anexo",
};
const tags: Readonly<Record<AskKind, string>> = {
  reimbursement: "pediu reembolso",
  "payment-request": "pediu um pagamento",
  "payment-notice": "avisou um pagamento",
  "agreed-amount": "valor combinado",
};

/** The conversation shares the person's period, bank rows and links with Dinheiro. */
export function conversationPart(records: Records, stream: Stream, aside: Aside): string {
  const senders = sendersOf(records);
  const days = stream.days.map(({ day, events }) => {
    const rows = events.map((event) =>
      event.kind === "message"
        ? bubble(records, event, senders)
        : `<li class="sheet pair-move">${moneyTable([{ row: event.row, aside: aside(event.row) }], undefined)}</li>`,
    );
    return `<h3 class="chat-day">${formatDay(day)}</h3><ol class="chat-events">${rows.join("")}</ol>`;
  });
  return (
    '<section class="person-part conversation" id="conversa"><h2 class="section-title">Conversa</h2>' +
    `<p class="note">${summary(stream)}</p>${days.join("")}</section>`
  );
}

function summary({ messages, movements }: Stream): string {
  const counts = [];
  if (messages) counts.push(messages === 1 ? "1 mensagem" : `${messages} mensagens`);
  if (movements) counts.push(movements === 1 ? "1 movimento" : `${movements} movimentos`);
  return counts.length === 0 ? "Nada nesta conversa no período." : `${counts.join(" e ")} no período.`;
}

function bubble(records: Records, event: StreamMessage, senders: Senders): string {
  const { message, sender, annotations } = event;
  const text = message.text ?? message.attachment?.caption;
  const author = sender === "other" ? `<strong>${senders(message)}</strong>` : "";
  const quoted = message.quotes === undefined ? "" : '<span class="chat-meta">respondendo a uma mensagem</span>';
  const forwarded = message.forwarded ? '<span class="chat-meta">encaminhada</span>' : "";
  const words = text === undefined ? "" : `<p class="words">${escapeHtml(text)}</p>`;
  return (
    `<li class="bubble${sender === "owner" ? " mine" : ""}">${author}${quoted}${forwarded}${words}${fileChip(event)}` +
    `<span class="chat-time">${formatTime(message.at)}</span>${annotations.map((each) => tag(records, each)).join("")}</li>`
  );
}

function fileChip({ document, message }: StreamMessage): string {
  if (document !== undefined) {
    const { total } = document.reading;
    const value = total.state === "read" ? ` · ${amount(total.value)}` : "";
    return `<a class="chat-file" href="${documentPath(document.hash)}">${labelOf(document)}${value}</a>`;
  }
  return message.attachment === undefined ? "" : `<span class="chat-file">${media[message.attachment.kind]}</span>`;
}

function tag(records: Records, { kind, link }: Annotation): string {
  const action = link === undefined ? "" : ` · ${destination(records, link)}`;
  return `<p class="asked-line">${icon("chat")}<span>${tags[kind]}${action}</span></p>`;
}

/** A question derived from the chat becomes a stored proposal after its first answer, even after undo. */
function destination(records: Records, link: StreamLink): string {
  const respond = (address: string) => `<a href="${address}">Responder em Pedidos</a>`;
  switch (link.kind) {
    case "reimbursement":
      return respond(reimbursementAddress("asks", reimbursementCode(link.asked)));
    case "payment-notice":
      return respond(toldAddress("asks", toldCode(link.told)));
    case "agreed-amount":
      return respond(agreementAddress("asks", agreementToldCode(link.told)));
    case "proposal": {
      const { proposal } = link;
      const code = proposalCode(proposal);
      if (waits(proposal)) return respond(reviewAddress("asks", code));
      // These three kinds of question refer to ledger entries, never to unresolved appearances.
      const question = questionOf(proposal, records.people, []);
      const words = answeredDone(proposal.state === "rejected" ? "reject" : "confirm", question);
      return `<a href="${reviewAddress("decided", code)}">${words}</a>`;
    }
  }
}
