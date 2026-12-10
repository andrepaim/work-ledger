import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addressCode, coded } from "../../src/web/address-code.ts";

// The code that stands for a text in an address. The texts here are invented.

describe("accept-addresses-hold-no-names: a code is the first 32 hexadecimal characters of the SHA-256 of what it stands for", () => {
  it("gives the first 32 characters of the SHA-256 of a text's UTF-8 bytes, in lowercase hexadecimal", () => {
    expect(addressCode("")).toBe("e3b0c44298fc1c149afbf4c8996fb924");
    expect(addressCode("abc")).toBe("ba7816bf8f01cfea414140de5dae2223");
    expect(addressCode("Reforma da cozinha")).toBe("3a7520526ea4e980e9d35c9af1798236");
    expect(addressCode("ação/?#%\"' ü😀")).toBe("2354b54039fda43b96f67a28dee41d43");
  });

  it("is the same as hashing the text's UTF-8 bytes, for any text", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        const digest = createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");

        expect(addressCode(text)).toBe(digest.slice(0, 32));
        expect(addressCode(text)).toMatch(/^[0-9a-f]{32}$/);
      }),
    );
  });

  it("finds the first thing, in order, whose text has the code asked for, and none when no text has it", () => {
    const things = [{ text: "obra a" }, { text: "obra b" }, { text: "obra b" }];
    const textOf = (thing: { readonly text: string }) => thing.text;

    expect(coded(things, addressCode("obra b"), textOf)).toBe(things[1]);
    expect(coded(things, addressCode("obra a"), textOf)).toBe(things[0]);
    expect(coded(things, addressCode("obra c"), textOf)).toBeUndefined();
    expect(coded(things, "obra a", textOf)).toBeUndefined();
    expect(coded([], addressCode("obra a"), textOf)).toBeUndefined();
  });
});
