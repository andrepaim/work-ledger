import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { everyone } from "../../src/core/everyone.ts";
import { namedLike } from "../../src/core/find.ts";
import { ownSide } from "../../src/core/ledger.ts";
import {
  contractorChat,
  depotName,
  depotTax,
  helperChat,
  inBank,
  inChat,
  inDocuments,
  worksName,
} from "./everyone-support.ts";

describe("accept-find-name: entries by part of their name, in the order of Pessoas, each at most once", () => {
  it("recognises current and previous names from every source with or without accents, including known name keys", () => {
    const entries = everyone(
      [
        { id: "a", name: "Celeste", identifiers: [contractorChat, depotName, worksName] },
        { id: ownSide, name: "Maria", identifiers: [] },
      ],
      [
        inChat(helperChat, "Mariana"),
        inChat(contractorChat, "Zé Maria", "Zezinho"),
        inBank(depotName, "Casa Maria"),
        inDocuments([depotTax], "Depósito são josé"),
      ],
    );
    expect(namedLike(entries, "MARÍA")).toEqual([
      { entry: entries[0], name: "Celeste", alias: "Zé Maria" },
      { entry: entries[2], name: "Mariana", alias: undefined },
    ]);
    for (const [word, alias] of [
      ["ELE", undefined],
      ["zinh", "Zezinho"],
      ["casa", "Casa Maria"],
      ["OBRAS", "obras inventadas"],
    ] as const) {
      expect(namedLike(entries, word)).toEqual([{ entry: entries[0], name: "Celeste", alias }]);
    }
    expect(namedLike(entries, "São JOSE")).toEqual([
      { entry: entries[3], name: "Depósito são josé", alias: undefined },
    ]);
  });

  it("does not match a blank, combining marks alone, a raw sender id, tax number, person id or an entry without a name", () => {
    const entries = everyone(
      [{ id: "id-of-record", name: "Vânia", identifiers: [depotTax, contractorChat] }],
      [inChat(helperChat)],
    );
    for (const word of ["", "   ", "\u0301", "@s.whatsapp.net", depotTax.value, "id-of-record", "undefined"]) {
      expect(namedLike(entries, word)).toEqual([]);
    }
  });

  it("preserves the order of the list, including distinct people who share a name", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("Luísa", "Luis", "Ana", "Ana Luísa")), (names) => {
        const entries = everyone(
          names.map((name, i) => ({ name, id: String(i), identifiers: [] })),
          [],
        );
        expect(namedLike(entries, " luis ").map((match) => match.name)).toEqual(names.filter((name) => name !== "Ana"));
      }),
    );
  });
});
