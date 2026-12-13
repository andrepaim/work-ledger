import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { agreementsTold, declineAgreementTold } from "../../src/core/agreement-asks.ts";
import { dayOf } from "../../src/core/conversation-day.ts";
import { dayIn, type Period } from "../../src/core/days.ts";
import { moneyWith, ownerSaid } from "../../src/core/entries.ts";
import { everyone, type Someone } from "../../src/core/everyone.ts";
import { paymentsTold, tellPayment } from "../../src/core/notice-asks.ts";
import type { Person } from "../../src/core/people.ts";
import { decide } from "../../src/core/proposals.ts";
import { type AskedBooks, reimburse, reimbursementsAsked } from "../../src/core/reimbursement-asks.ts";
import { type StreamMessage, streamWith } from "../../src/core/stream.ts";
import { emptyRecords } from "../../src/store/rows.ts";
import { bankOf, invented } from "../web/money-support.ts";
import { stageBooks } from "./agreement-support.ts";
import { keeping, readDay } from "./day-support.ts";
import { noticeBooks, reimbursementOf } from "./notice-support.ts";
import {
  appearancesIn,
  booksOf,
  contractor,
  contractorId,
  files,
  gravelAsk,
  helperId,
  messages,
  ownerId,
  photo,
  said,
  sandAsk,
  told,
} from "./reimbursement-support.ts";
import { accepted } from "./support.ts";

// The same invented contractor appears in a group, a direct conversation and at the bank.
const joana: Person = {
  ...contractor,
  identifiers: [...contractor.identifiers, { kind: "name", value: "joana empreiteira" }],
};
const answering = { request: "pedido-1", author: "owner", at: "2026-12-11T13:00:00.000Z" };
const day = "2026-01-09";
const friday = { from: day, to: day };
const entryOf = (books: AskedBooks) => everyone(books.people, appearancesIn(books))[0] as Someone;

function withJoana(books: AskedBooks, period?: Period) {
  return streamWith(books, entryOf(books), period, told);
}

function chat(books: AskedBooks): readonly StreamMessage[] {
  const stream = withJoana(books);
  if (stream === undefined) {
    throw new Error("no stream");
  }
  return stream.days.flatMap(({ events }) => events.filter((event) => event.kind === "message"));
}

function marks(books: AskedBooks, id: string) {
  return chat(books).find(({ message }) => message.message === id)?.annotations;
}

describe("accept-stream-with-person: the conversations an entry speaks in, together with the money that moved", () => {
  it("has no stream when the entry appears at the bank alone", () => {
    const bank = bankOf([invented("one", { counterparty: joana.name })]);
    expect(withJoana({ ...emptyRecords, bank, people: [joana] })).toBeUndefined();
  });

  it("keeps an empty stream for a period in which nothing happened", () => {
    expect(withJoana(booksOf(), friday)).toStrictEqual({ messages: 0, movements: 0, days: [] });
  });

  it("takes every sender in the entry's chats, even if the entry spoke outside the period, and no other chat", () => {
    const only = said("first", "2026-01-09T02:59:59Z", "Oi");
    const reply = said("second", "2026-01-09T03:00:00Z", "Bom dia", {
      fromOwner: true,
      sender: ownerId,
      quotes: "first",
    });
    const other = photo("photo", "2026-01-10T02:59:59Z", "Orçamento", {
      conversation: "grupo",
      sender: helperId,
      forwarded: true,
    });
    const there = said("first", "2026-01-10T03:00:00Z", "Oi", { conversation: "grupo" });
    const missing = said("missing", reply.at, "Excluída");
    const elsewhere = said("third", reply.at, "De fora", { conversation: "outra", sender: helperId });
    const conversations = keeping([other, there, missing, only, reply, elsewhere], { missing: ["missing"] });
    const books = { ...emptyRecords, people: [joana], conversations };
    expect(withJoana(books, friday)).toStrictEqual({
      messages: 2,
      movements: 0,
      days: [
        {
          day,
          events: [
            { kind: "message", message: reply, sender: "owner", document: undefined, annotations: [] },
            { kind: "message", message: other, sender: "other", document: undefined, annotations: [] },
          ],
        },
      ],
    });
    expect(chat(books).map(({ message, sender }) => [message, sender])).toStrictEqual([
      [only, "entry"],
      [reply, "owner"],
      [other, "other"],
      [there, "entry"],
    ]);
  });

  it("gathers all sender identifiers of one person without repeating their shared group", () => {
    const alternate = "second@s.whatsapp.net";
    const profile: Person = {
      ...joana,
      identifiers: [...joana.identifiers, { kind: "chat-sender", source: "wacli", value: alternate }],
    };
    const conversations = keeping([
      said("a", "2026-01-09T13:00:00Z", "Oi"),
      said("b", "2026-01-09T13:01:00Z", "Olá", { sender: alternate }),
      said("c", "2026-01-09T13:02:00Z", "Bom dia", { sender: helperId }),
    ]);
    expect(chat({ ...emptyRecords, people: [profile], conversations }).map((event) => event.sender)).toEqual([
      "entry",
      "entry",
      "other",
    ]);
  });

  it("places messages before bank movements of the same instant, keeping ties in source order", () => {
    const at = "2026-01-09T15:00:01Z";
    const movements = ["15:00:01.090", "15:00:01.000", "15:00:00.999", "15:00:01.000"].map((time, index) =>
      invented(String(index), { date: `${day}T${time}Z`, counterparty: joana.name }),
    );
    const conversations = keeping([
      said("a", at, "Oi"),
      said("b", at, "Oi", { sender: undefined }),
      said("c", "2026-01-09T15:00:02Z", "Tchau"),
    ]);
    const books = { ...emptyRecords, people: [joana], bank: bankOf(movements), conversations };
    const stream = withJoana(books);
    expect(stream).toMatchObject({ messages: 3, movements: 4 });
    expect(
      stream?.days[0]?.events.map((e) =>
        e.kind === "message" ? [e.message.message, e.sender] : e.row.movement.transaction,
      ),
    ).toEqual(["2", ["a", "entry"], ["b", "other"], "1", "3", "0", ["c", "entry"]]);
  });

  it("shows the file read, and no document for one unread or never fetched, also for an entry of nobody's", () => {
    const books = booksOf({ people: [], asks: {} });
    const gravel = books.readings.find(({ hash }) => hash === files.gravel);
    expect(chat(books)[0]).toMatchObject({ sender: "entry", document: gravel });
    expect(chat({ ...books, readings: [] })[0]?.document).toBeUndefined();
    expect(chat({ ...books, conversations: { ...books.conversations, attachments: [] } })[0]?.document).toBeUndefined();
  });

  it.each([
    { from: "2026-00-00", to: day },
    { from: day, to: "2026-13-01" },
    { from: "2026-01-10", to: day },
  ])("holds nothing for an invalid period %j", (period) => {
    const books = {
      ...emptyRecords,
      people: [joana],
      conversations: keeping([said("a", "2026-01-09T15:00:01Z", "Oi")]),
    };
    expect(withJoana(books, period)?.days).toEqual([]);
  });

  it("takes each present message and each movement moneyWith gives just once, in local days and by instant", () => {
    const times = fc.array(
      fc.record({
        second: fc.nat(259199),
        missing: fc.boolean(),
        owner: fc.boolean(),
        bank: fc.boolean(),
        other: fc.boolean(),
      }),
      { maxLength: 18 },
    );
    fc.assert(
      fc.property(
        times,
        fc.constantFrom("UTC", "America/Sao_Paulo", "Asia/Kolkata"),
        fc.boolean(),
        (generated, zone, all) => {
          const period = all ? undefined : friday;
          const rows = generated.map((fields, index) => ({
            ...fields,
            id: String(index),
            at: new Date(Date.UTC(2026, 0, 8, 0, 0, fields.second)).toISOString(),
          }));
          const kept = [
            said("earlier", "2026-01-07T15:00:00Z", "Oi"),
            ...rows
              .filter((row) => !row.bank)
              .map((row) =>
                said(row.id, row.at.replace(".000", ""), "Olá", {
                  fromOwner: row.owner,
                  sender: row.other ? helperId : contractorId,
                }),
              ),
          ];
          const conversations = keeping(kept, { missing: rows.filter((row) => row.missing).map((row) => row.id) });
          const bank = bankOf(
            rows
              .filter((row) => row.bank)
              .map((row) => invented(row.id, { date: row.at, counterparty: row.other ? "Outro" : joana.name })),
          );
          const books = { ...emptyRecords, people: [joana], conversations, bank };
          const entry = entryOf(books);
          const stream = streamWith(books, entry, period, { ...told, zone });
          const expected = conversations.observations
            .filter(
              ({ message, missingSince }) => missingSince === undefined && (all || dayIn(message.at, zone) === day),
            )
            .map(({ message }) => message);
          const money = moneyWith(bank, entry, period, zone, ownerSaid(books.people, bank)).rows;
          const events = stream?.days.flatMap((group) => group.events);
          expect(stream).toMatchObject({ messages: expected.length, movements: money.length });
          expect(events?.flatMap((event) => (event.kind === "message" ? [event.message] : []))).toEqual(
            expected.toSorted((a, b) => a.at.localeCompare(b.at)),
          );
          expect(events?.flatMap((event) => (event.kind === "movement" ? [event.row] : []))).toEqual(
            money.toSorted((a, b) => a.movement.date.localeCompare(b.movement.date)),
          );
          const instants = events?.map((event) =>
            Date.parse(event.kind === "message" ? event.message.at : event.row.movement.date),
          );
          expect(instants).toEqual(instants?.toSorted((a, b) => a - b));
          const days = stream?.days.flatMap((group) => group.events.map(() => group.day));
          expect(days).toEqual(
            events?.map((event) => dayIn(event.kind === "message" ? event.message.at : event.row.movement.date, zone)),
          );
          expect(stream?.days.map((group) => group.day)).toEqual([...new Set(days)]);
        },
      ),
    );
  });
});

describe("accept-stream-annotations: what each current ask says of a message and where it leads", () => {
  it("shows each ask only where said, in reading order, and leaves a request and a reimbursement without an item unlinked", () => {
    const books = booksOf({
      items: [],
      asks: { "2026-10-19": [gravelAsk({ kind: "payment-request", saidIn: [2] }), gravelAsk()] },
    });
    const reimbursement = { kind: "reimbursement", link: undefined };
    expect(chat(books).map(({ annotations }) => annotations)).toStrictEqual([
      [reimbursement],
      [{ kind: "payment-request", link: undefined }, reimbursement],
      [],
      [],
      [],
    ]);
  });

  it("does not annotate a stale or refused day, including when a new earlier message changed the numbering", () => {
    const books = booksOf();
    const conversations = {
      ...books.conversations,
      observations: [
        ...books.conversations.observations,
        ...keeping([said("added", "2026-10-19T12:55:00Z", "Oi")]).observations,
      ],
    };
    expect(chat({ ...books, conversations }).flatMap((event) => event.annotations)).toEqual([]);
    const refused = booksOf({ asks: { "2026-10-19": [gravelAsk({ saidIn: [999] })] } });
    expect(chat(refused).flatMap((event) => event.annotations)).toEqual([]);
  });

  it("leaves the same id in another conversation unmarked", () => {
    const books = booksOf();
    const again = { ...messages().gravel, conversation: "grupo" };
    const conversations = {
      ...books.conversations,
      observations: [...books.conversations.observations, ...keeping([again]).observations],
    };
    const both = chat({ ...books, conversations }).filter(({ message }) => message.message === again.message);
    expect(both.map((event) => event.annotations.length)).toEqual([1, 0]);
    expect(both.map((event) => event.document?.hash)).toEqual([files.gravel, undefined]);
  });

  it("tells identical asks on different days or in different conversations apart", () => {
    const ask = sandAsk();
    const books = booksOf({ asks: { "2026-10-19": [ask], "2026-10-20": [ask] } });
    const group = "grupo";
    const extra = [messages().gravel, messages().ask].map((message) => ({ ...message, conversation: group }));
    const conversations = {
      ...books.conversations,
      observations: [...books.conversations.observations, ...keeping(extra).observations],
    };
    const day = "2026-10-19";
    const read = dayOf(conversations, books.readings, { conversation: group, day, zone: told.zone });
    if (!read) throw new Error("missing day");
    const days = [...books.days, readDay(day, told.hashOf(read), { asks: [ask] }, { conversation: group })];
    const events = chat({ ...books, conversations, days });
    expect(
      events
        .map((event) => event.annotations[0]?.link)
        .map((link) => (link?.kind === "reimbursement" ? link.asked.document.hash : link)),
    ).toEqual([files.gravel, undefined, files.gravel, undefined, undefined, files.sand, files.sand]);
  });

  it("distinguishes two asks made on the same day and links a later answered receipt of a multi-item ask", () => {
    const { gravel, ask, sand } = messages();
    const sameDay = { ...sand, at: "2026-10-19T13:02:00Z" };
    const first = gravelAsk({ saidIn: [2], about: [1, 3] });
    const second = sandAsk({ saidIn: [3], about: [3] });
    const books = booksOf({ kept: [gravel, ask, sameDay], asks: { "2026-10-19": [first, second] } });
    const [one, two] = reimbursementsAsked(books, appearancesIn(books), told);
    if (!one || !two) throw new Error("missing receipt");
    expect(marks(books, "m-2")?.[0]?.link).toEqual({ kind: "reimbursement", asked: one });
    expect(marks(books, "m-4")?.[0]?.link).toBeUndefined();
    const yes = accepted(reimburse(books, two, answering));
    const after = { ...books, ...yes };
    expect(marks(after, "m-2")?.[0]?.link).toEqual({ kind: "reimbursement", asked: one });
    const onlySecond = {
      ...after,
      ledger: { ...after.ledger, obligations: [...after.ledger.obligations, reimbursementOf("other", one.item)] },
    };
    expect(marks(onlySecond, "m-2")?.[0]?.link).toEqual({ kind: "proposal", proposal: yes.proposals[0] });
  });

  it("follows each receipt's own question to its answer, and back to its waiting proposal after undo", () => {
    const books = booksOf();
    const [sand, gravel] = reimbursementsAsked(books, appearancesIn(books), told);
    if (!gravel || !sand) throw new Error("no receipt");
    const annotation = { kind: "reimbursement", link: { kind: "reimbursement", asked: gravel } };
    expect(marks(books, "m-1")).toStrictEqual([annotation]);
    expect(marks(books, "m-2")).toStrictEqual([annotation]);
    expect(marks(books, "m-4")).toStrictEqual([
      { kind: "reimbursement", link: { kind: "reimbursement", asked: sand } },
    ]);
    const yes = accepted(reimburse(books, gravel, answering));
    const after = { ...books, ...yes };
    expect(marks(after, "m-2")).toStrictEqual([
      { kind: "reimbursement", link: { kind: "proposal", proposal: yes.proposals[0] } },
    ]);
    const another = {
      ...after,
      ledger: { ...after.ledger, obligations: [...after.ledger.obligations, reimbursementOf("other", sand.item)] },
    };
    expect(marks(another, "m-4")).toStrictEqual([{ kind: "reimbursement", link: undefined }]);
    const undo = accepted(
      decide(yes, {
        id: "undo",
        proposal: "reimbursed:pedido-1",
        expectedVersion: 2,
        action: "undo",
        at: answering.at,
        author: answering.author,
      }),
    );
    expect(marks({ ...books, ...undo }, "m-2")).toStrictEqual([
      { kind: "reimbursement", link: { kind: "proposal", proposal: undo.proposals[0] } },
    ]);
  });

  it("marks a payment only where announced and links the proposal once its parts are settled", () => {
    const books = noticeBooks();
    const [payment] = paymentsTold(books, appearancesIn(books), told);
    if (!payment) throw new Error("no notice");
    expect(marks(books, "m-7")).toEqual([]);
    expect(marks(books, "m-8")).toStrictEqual([
      { kind: "payment-notice", link: { kind: "payment-notice", told: payment } },
    ]);
    const yes = accepted(tellPayment(books, payment, answering));
    expect(marks({ ...books, ...yes }, "m-8")).toStrictEqual([
      { kind: "payment-notice", link: { kind: "proposal", proposal: yes.proposals[0] } },
    ]);
    expect(marks(noticeBooks({ payments: [], links: [] }), "m-8")).toStrictEqual([
      { kind: "payment-notice", link: undefined },
    ]);
  });

  it("does not link a proposal that answers a different payment or another kind of ask", () => {
    const books = noticeBooks();
    const [payment] = paymentsTold(books, appearancesIn(books), told);
    const stage = stageBooks();
    const [agreement] = agreementsTold(stage, appearancesIn(stage), told);
    if (!payment || !agreement) throw new Error("missing questions");
    const different = { ...payment, notice: { ...payment.notice, message: "another" } };
    const yes = accepted(tellPayment(books, different, answering));
    const no = accepted(declineAgreementTold(stage, agreement, { ...answering, request: "different" }));
    const after = { ...books, ...yes, proposals: [...yes.proposals, ...no.proposals] };
    expect(marks(after, "m-8")).toStrictEqual([{ kind: "payment-notice", link: undefined }]);
  });

  it("marks both sides of a settled amount, including when the owner declined or nobody was recorded", () => {
    const books = stageBooks();
    const [agreement] = agreementsTold(books, appearancesIn(books), told);
    if (!agreement) throw new Error("no agreement");
    expect(marks(books, "m-21")).toStrictEqual([
      { kind: "agreed-amount", link: { kind: "agreed-amount", told: agreement } },
    ]);
    const no = accepted(declineAgreementTold(books, agreement, answering));
    expect(marks({ ...books, ...no }, "m-20")).toStrictEqual([
      { kind: "agreed-amount", link: { kind: "proposal", proposal: no.proposals[0] } },
    ]);
    expect(marks(stageBooks({ people: [] }), "m-20")).toStrictEqual([{ kind: "agreed-amount", link: undefined }]);
  });
});
