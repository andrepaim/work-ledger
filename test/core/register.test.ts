import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Appearance } from "../../src/core/appearances.ts";
import { emptyBank } from "../../src/core/bank.ts";
import { keyOf } from "../../src/core/entries.ts";
import { everyone, type Someone } from "../../src/core/everyone.ts";
import { emptyLedger } from "../../src/core/ledger.ts";
import type { People, Person } from "../../src/core/people.ts";
import { type Books, decide, type Proposal } from "../../src/core/proposals.ts";
import { longestName } from "../../src/core/reading.ts";
import {
  type Registration,
  type Renaming,
  recordingOf,
  registerPerson,
  registrationUnder,
  renamedUnder,
  renameOf,
  renameRecorded,
} from "../../src/core/register.ts";
import { isRegistration, isRenaming, proposedPersonId, registrationId, renamingId } from "../../src/core/who-is-who.ts";
import {
  clientName,
  contractorChat,
  depotName,
  depotTax,
  helperChat,
  inBank,
  inChat,
  inDocuments,
  peopleHolding,
  someAppearances,
  someHolders,
} from "./everyone-support.ts";
import { owed, paid } from "./support.ts";

// Registering an entry of nobody's as a person, as the owner does from its page: invented people, the invented ways
// they appear and invented requests. Every id, name, tax number and instant is invented.

type Unknown = Extract<Someone, { readonly as: "unknown" }>;

const at = "2026-12-10T17:05:00.000Z";

const contractor: Person = { id: "contractor", name: "Empreiteiro Inventado", identifiers: [contractorChat] };

/** The helper in the chat and the client at the bank and in the documents, both nobody's; the contractor recorded. */
const chat = inChat(helperChat, "Ajudante");
const banked = inBank(clientName, "CLIENTE INVENTADO");
const documents = inDocuments([depotTax, clientName], "Cliente Inventado Ltda");
const listed: readonly Appearance[] = [inChat(contractorChat, "Empreiteiro"), chat, banked, documents];

/** The client's entry of nobody's: the bank's and the documents' appearances, joined by the key of their name. */
const client: Unknown = {
  as: "unknown",
  name: "CLIENTE INVENTADO",
  identifiers: [clientName, depotTax],
  appearances: [banked, documents],
};

/** Books with the contractor recorded, a payment and an obligation in the ledger, and `proposals`. */
const booksWith = (...proposals: readonly Proposal[]): Books => ({
  ledger: { ...emptyLedger, payments: [paid("p", 100)], obligations: [owed("o", 100)] },
  bank: emptyBank,
  people: [contractor],
  proposals,
});

/** A registration of `entry` as `name` under the request `request`, by the owner. */
const registration = (entry: Someone, name = "Cliente Inventado", request = "pedido-1"): Registration => ({
  entry,
  name,
  request,
  author: "owner",
  at,
});

/** A proposal under `id` that waits, holding `changes`. */
const waiting = (id: string, changes: Proposal["changes"], state: Proposal["state"] = "suggested"): Proposal => ({
  id,
  state,
  version: 1,
  changes,
  decisions: [],
});

describe("accept-register-person: an entry of nobody's is registered as a person, proposed and confirmed at once", () => {
  it("suggests one change that records the person under the id of the entry's first identifier, with its identifiers in order, and confirms it under the request's id", () => {
    const person: Person = {
      id: proposedPersonId(clientName),
      name: "Cliente Inventado",
      identifiers: [clientName, depotTax],
    };

    expect(registerPerson(booksWith(), listed, registration(client))).toEqual({
      ok: true,
      value: {
        ...booksWith(),
        people: [contractor, person],
        proposals: [
          {
            id: "registered:pedido-1",
            state: "confirmed",
            version: 2,
            changes: [{ kind: "record-person", person }],
            decisions: [
              {
                id: "pedido-1",
                proposal: "registered:pedido-1",
                expectedVersion: 1,
                author: "owner",
                at,
                action: "confirm",
              },
            ],
          },
        ],
      },
    });
    expect(registrationId("pedido-1")).toBe("registered:pedido-1");
  });

  it("tells a registration's id from any other, by the form registrationId gives, at its start only", () => {
    expect(
      [registrationId("pedido-1"), "registered:", "who-is-who:registered:x", "x:registered:", "registered"].map(
        isRegistration,
      ),
    ).toEqual([true, true, false, false, false]);
  });

  it("reads the name as a rename reads it, without the whitespace at its ends and each run inside it one space, and allows one as long as a name may be once read", () => {
    for (const [name, read] of [
      [" Cliente \t Inventado\n", "Cliente Inventado"],
      ["Cliente Inventado", "Cliente Inventado"],
      ["C", "C"],
      [` ${"c".repeat(longestName)}  `, "c".repeat(longestName)],
    ] as const) {
      const outcome = registerPerson(booksWith(), listed, registration(client, name));

      expect(outcome.ok && outcome.value.people.at(-1)?.name).toBe(read);
    }
  });

  it("refuses a blank name and one longer than a name may be, through the people's rule, writing neither the proposal nor the person", () => {
    for (const name of ["", "   ", "c".repeat(longestName + 1)]) {
      expect(registerPerson(booksWith(), listed, registration(client, name))).toEqual({
        ok: false,
        refusal: {
          reason: "change-refused",
          index: 0,
          refusal: { reason: "malformed-name", person: proposedPersonId(clientName) },
        },
      });
    }
  });

  it("refuses a person and an appearance of more than one person, which are nobody's no longer", () => {
    const person: Someone = { as: "person", person: contractor, appearances: [] };
    const ambiguous: Someone = { as: "ambiguous", people: [contractor], appearance: documents };

    for (const entry of [person, ambiguous]) {
      expect(registerPerson(booksWith(), listed, registration(entry))).toEqual({
        ok: false,
        refusal: { reason: "not-nobodys" },
      });
    }
  });

  it("refuses an entry that a question of who is who waiting, suggested or left pending, touches, naming the first, to be answered in A conferir", () => {
    const newPerson = waiting("who-is-who:client", [
      { kind: "record-person", person: { id: "person:client", name: "Cliente", identifiers: [depotTax] } },
    ]);
    const pending = waiting(
      "who-is-who:given",
      [{ kind: "add-identifier", person: contractor.id, identifier: clientName }],
      "pending",
    );

    expect(registerPerson(booksWith(newPerson, pending), listed, registration(client))).toEqual({
      ok: false,
      refusal: { reason: "asked-in-review", proposal: "who-is-who:client" },
    });
    expect(registerPerson(booksWith(pending), listed, registration(client))).toEqual({
      ok: false,
      refusal: { reason: "asked-in-review", proposal: "who-is-who:given" },
    });
  });

  it("registers an entry that only a question decided, or one about someone else, touches", () => {
    const rejected = {
      ...waiting("who-is-who:client", [{ kind: "add-identifier", person: "x", identifier: clientName }]),
    };
    const decided: Proposal = { ...rejected, state: "rejected", version: 2 };
    const elsewhere = waiting("who-is-who:helper", [
      { kind: "record-person", person: { id: "person:helper", name: "Ajudante", identifiers: [helperChat] } },
    ]);

    expect(registerPerson(booksWith(decided, elsewhere), listed, registration(client)).ok).toBe(true);
  });

  it("refuses the same request twice as a duplicate, and takes a new one after the first was undone and refused", () => {
    const first = registerPerson(booksWith(), listed, registration(client));
    const once = first.ok ? first.value : booksWith();

    expect(registerPerson(once, listed, registration(client))).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "registered:pedido-1" },
    });

    const command = { proposal: "registered:pedido-1", author: "owner", at } as const;
    const undone = decide(once, { ...command, id: "desfazer", expectedVersion: 2, action: "undo" });
    const refused = undone.ok
      ? decide(undone.value, { ...command, id: "recusar", expectedVersion: 3, action: "reject" })
      : undone;
    const again = refused.ok
      ? registerPerson(refused.value, listed, registration(client, "Outro Nome", "pedido-2"))
      : refused;

    expect(again.ok && again.value.people.map(({ id, name }) => [id, name])).toEqual([
      [contractor.id, contractor.name],
      [proposedPersonId(clientName), "Outro Nome"],
    ]);
    expect(again.ok && again.value.proposals.map(({ id, state }) => [id, state])).toEqual([
      ["registered:pedido-1", "rejected"],
      ["registered:pedido-2", "confirmed"],
    ]);
  });

  it("refuses, writing nothing, when the people refuse the person: a person under that id recorded already", () => {
    const books: Books = {
      ...booksWith(),
      people: [contractor, { id: proposedPersonId(clientName), name: "Antigo", identifiers: [depotName] }],
    };

    expect(registerPerson(books, listed, registration(client))).toEqual({
      ok: false,
      refusal: {
        reason: "change-refused",
        index: 0,
        refusal: { reason: "repeated-person", person: proposedPersonId(clientName) },
      },
    });
  });
});

/** The entries of nobody's of `entries`. */
const unknownOf = (entries: readonly Someone[]): readonly Unknown[] =>
  entries.flatMap((entry) => (entry.as === "unknown" ? [entry] : []));

/** Books with `people` and nothing else but an item of the ledger, a bank's import and a proposal decided. */
const someBooks = (people: People): Books => ({
  ledger: { ...emptyLedger, payments: [paid("p", 100)] },
  bank: { ...emptyBank, imports: [] },
  people,
  proposals: [{ ...waiting("other", [{ kind: "withdraw", allocation: "a" }]), state: "rejected", version: 2 }],
});

describe("accept-register-person: after registering any entry of nobody's, and undoing it", () => {
  it("gives the person exactly the entry's appearances, leaves no entry of nobody's under its key, and changes only the people and the proposals", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, fc.nat(), (holders, appearances, pick) => {
        const books = someBooks(peopleHolding(holders));
        const before = unknownOf(everyone(books.people, appearances));
        fc.pre(before.length > 0);
        const chosen = before[pick % before.length] as Unknown;
        const outcome = registerPerson(books, appearances, registration(chosen, "Pessoa Registrada"));
        expect(outcome.ok).toBe(true);
        const after = outcome.ok ? outcome.value : books;
        const entries = everyone(after.people, appearances);

        expect(
          entries.find((each) => each.as === "person" && each.person.id === proposedPersonId(chosen.identifiers[0])),
        ).toEqual({
          as: "person",
          person: {
            id: proposedPersonId(chosen.identifiers[0]),
            name: "Pessoa Registrada",
            identifiers: chosen.identifiers,
          },
          appearances: chosen.appearances,
        });
        expect(entries.map(keyOf)).not.toContain(keyOf(chosen));
        expect(unknownOf(entries)).toEqual(before.filter((each) => each !== chosen));
        expect({ ...after, people: books.people, proposals: books.proposals }).toEqual(books);
        expect(after.proposals.slice(0, -1)).toEqual(books.proposals);
      }),
    );
  });

  it("gives back the people as they were once the decision is undone, the proposal waiting again", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, fc.nat(), (holders, appearances, pick) => {
        const books = someBooks(peopleHolding(holders));
        const before = unknownOf(everyone(books.people, appearances));
        fc.pre(before.length > 0);
        const chosen = before[pick % before.length] as Unknown;
        const registered = registerPerson(books, appearances, registration(chosen));
        const undone = registered.ok
          ? decide(registered.value, {
              id: "desfazer",
              proposal: registrationId("pedido-1"),
              expectedVersion: 2,
              author: "owner",
              at,
              action: "undo",
            })
          : registered;

        expect(undone.ok && undone.value.people).toEqual(books.people);
        expect(undone.ok && { ...undone.value, proposals: books.proposals }).toEqual(books);
        expect(undone.ok && undone.value.proposals.at(-1)?.state).toBe("suggested");
      }),
    );
  });
});

describe("accept-register-person: a registration is found again by its request, and a person by the decision that recorded them", () => {
  it("gives the person a registration under the request recorded, and none for another request or a proposal under that id of another change", () => {
    const registered = registerPerson(booksWith(), listed, registration(client));
    const proposals = registered.ok ? registered.value.proposals : [];
    const other = waiting(registrationId("pedido-2"), [{ kind: "withdraw", allocation: "a" }]);

    expect(registrationUnder([waiting("x", []), ...proposals], "pedido-1")).toEqual({
      id: proposedPersonId(clientName),
      name: "Cliente Inventado",
      identifiers: [clientName, depotTax],
    });
    expect(registrationUnder(proposals, "pedido-2")).toBeUndefined();
    expect(registrationUnder([other], "pedido-2")).toBeUndefined();
    expect(registrationUnder([waiting(registrationId("pedido-3"), [])], "pedido-3")).toBeUndefined();
  });

  it("finds the confirmed proposal one of whose changes recorded the person, never one that waits or was refused, nor one that recorded someone else", () => {
    const records = (id: string, person: string, state: Proposal["state"]): Proposal => ({
      ...waiting(id, [
        { kind: "add-identifier", person, identifier: depotName },
        { kind: "record-person", person: { id: person, name: "Alguém", identifiers: [] } },
      ]),
      state,
    });
    const proposals = [
      records("refused", "person:a", "rejected"),
      records("waits", "person:a", "suggested"),
      records("someone-else", "person:b", "confirmed"),
      records("recorded", "person:a", "confirmed"),
    ];

    expect(recordingOf(proposals, "person:a")?.id).toBe("recorded");
    expect(recordingOf(proposals, "person:b")?.id).toBe("someone-else");
    expect(recordingOf(proposals, "person:c")).toBeUndefined();
    expect(
      recordingOf(
        [records("given", "person:c", "confirmed")].map((each) => ({ ...each, changes: each.changes.slice(0, 1) })),
        "person:c",
      ),
    ).toBeUndefined();
  });
});

/** The contractor's entry, a person recorded, with the name `name` in the books. */
const contractorEntry = (name = contractor.name): Someone => ({
  as: "person",
  person: { ...contractor, name },
  appearances: [listed[0] as Appearance],
});

/** A rename of `entry` to `name` under the request `request`, by the owner. */
const renaming = (entry: Someone, name: string, request = "pedido-1"): Renaming => ({
  entry,
  name,
  request,
  author: "owner",
  at,
});

describe("accept-rename-person: a person recorded is renamed by hand, proposed and confirmed at once", () => {
  it("suggests one change that renames the person from the name they have, and confirms it under the request's id", () => {
    const change = { kind: "rename-person", person: contractor.id, replaces: contractor.name, name: "Zé da Obra" };

    expect(renameRecorded(booksWith(), renaming(contractorEntry(), "Zé da Obra"))).toEqual({
      ok: true,
      value: {
        ...booksWith(),
        people: [{ ...contractor, name: "Zé da Obra" }],
        proposals: [
          {
            id: "renamed:pedido-1",
            state: "confirmed",
            version: 2,
            changes: [change],
            decisions: [
              {
                id: "pedido-1",
                proposal: "renamed:pedido-1",
                expectedVersion: 1,
                author: "owner",
                at,
                action: "confirm",
              },
            ],
          },
        ],
      },
    });
    expect(renamingId("pedido-1")).toBe("renamed:pedido-1");
  });

  it("tells a rename's id from any other, by the form renamingId gives, at its start only", () => {
    expect(
      [renamingId("pedido-1"), "renamed:", "registered:pedido-1", "x:renamed:", "renamed"].map(isRenaming),
    ).toEqual([true, true, false, false, false]);
  });

  it("reads the name without the whitespace at its ends, each run inside it one space, and allows one as long as a name may be", () => {
    for (const [typed, name] of [
      ["  Zé \t da  Obra\n", "Zé da Obra"],
      ["Z", "Z"],
      [` ${"z".repeat(longestName)} `, "z".repeat(longestName)],
    ] as const) {
      const outcome = renameRecorded(booksWith(), renaming(contractorEntry(), typed));

      expect(outcome.ok && outcome.value.people).toEqual([{ ...contractor, name }]);
    }
  });

  it("records nothing for the name the person has, once read, under any request", () => {
    for (const typed of [contractor.name, `  ${contractor.name.replace(" ", "   ")} `]) {
      expect(renameRecorded(booksWith(), renaming(contractorEntry(), typed))).toEqual({ ok: true, value: booksWith() });
    }
    expect(renameRecorded(booksWith(), renaming(contractorEntry(), "empreiteiro inventado"))).toMatchObject({
      ok: true,
      value: { people: [{ ...contractor, name: "empreiteiro inventado" }] },
    });
  });

  it("refuses a blank name and one longer than a name may be, through the people's rule, writing nothing", () => {
    for (const name of ["", "   ", "z".repeat(longestName + 1)]) {
      expect(renameRecorded(booksWith(), renaming(contractorEntry(), name))).toEqual({
        ok: false,
        refusal: { reason: "change-refused", index: 0, refusal: { reason: "malformed-name", person: contractor.id } },
      });
    }
  });

  it("refuses an entry of nobody's and an appearance of more than one person, which are no person recorded", () => {
    const ambiguous: Someone = { as: "ambiguous", people: [contractor], appearance: documents };

    for (const entry of [client, ambiguous]) {
      expect(renameRecorded(booksWith(), renaming(entry, "Outro"))).toEqual({
        ok: false,
        refusal: { reason: "not-a-person" },
      });
    }
  });

  it("refuses the same request again as a duplicate when it would rename again, and a person renamed meanwhile", () => {
    const once = renameRecorded(booksWith(), renaming(contractorEntry(), "Zé da Obra"));
    const books = once.ok ? once.value : booksWith();

    expect(renameRecorded(books, renaming(contractorEntry("Zé da Obra"), "Zé"))).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "renamed:pedido-1" },
    });
    expect(renameRecorded(books, renaming(contractorEntry(), "Zé", "pedido-2"))).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 0, refusal: { reason: "name-changed", person: contractor.id } },
    });
  });

  it("is undone back to the name it replaced, the proposal waiting again", () => {
    const once = renameRecorded(booksWith(), renaming(contractorEntry(), "Zé da Obra"));
    const undone = once.ok
      ? decide(once.value, {
          id: "desfazer",
          proposal: renamingId("pedido-1"),
          expectedVersion: 2,
          author: "owner",
          at,
          action: "undo",
        })
      : once;

    expect(undone.ok && undone.value.people).toEqual([contractor]);
    expect(undone.ok && undone.value.proposals.map(({ id, state }) => [id, state])).toEqual([
      ["renamed:pedido-1", "suggested"],
    ]);
  });
});

describe("accept-rename-person: a rename is found again by its request, and a person by the rename in force", () => {
  /** A rename by hand of `person` under `request`, in `state`. */
  const renamed = (request: string, person: string, state: Proposal["state"]): Proposal => ({
    ...waiting(renamingId(request), [{ kind: "rename-person", person, replaces: "Antes", name: "Depois" }]),
    state,
  });

  it("says a request renamed only while its proposal is confirmed", () => {
    const proposals = [renamed("a", "person:a", "confirmed"), renamed("b", "person:a", "suggested")];

    expect(["a", "b", "c"].map((request) => renamedUnder(proposals, request))).toEqual([true, false, false]);
  });

  it("finds the last confirmed rename by hand of the person, never one that waits or was refused, of someone else, or not by hand", () => {
    const byOthers: Proposal = {
      ...waiting("who-is-who:x", [{ kind: "rename-person", person: "person:a", replaces: "A", name: "B" }]),
      state: "confirmed",
    };
    const proposals = [
      renamed("first", "person:a", "confirmed"),
      renamed("second", "person:a", "confirmed"),
      renamed("refused", "person:a", "rejected"),
      renamed("waits", "person:a", "suggested"),
      renamed("someone-else", "person:b", "confirmed"),
      byOthers,
    ];

    expect(renameOf(proposals, "person:a")?.id).toBe(renamingId("second"));
    expect(renameOf(proposals, "person:b")?.id).toBe(renamingId("someone-else"));
    expect(renameOf(proposals, "person:c")).toBeUndefined();
    expect(
      renameOf([byOthers, { ...renamed("none", "person:a", "confirmed"), changes: [] }], "person:a"),
    ).toBeUndefined();
  });
});
